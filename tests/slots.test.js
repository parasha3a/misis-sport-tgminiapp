import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, sections, times } from '../src/slots.js';
const date = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+86400000));
const form = {date,section:'chess',time:'09:00',name:'Иван Иванов',group:'БПИ-23',email:'ivan@example.com'};
test('booking counts are shared, isolated by date and section, and cancellation needs a secret',()=>{
 const store=createStore(':memory:');const reservation=store.book(form);
 assert.equal(store.list(date).find(s=>s.id==='chess').slots[0].booked,1);
 assert.equal(store.list(date).find(s=>s.id==='gym').slots[0].booked,0);
 assert.throws(()=>store.book(form),/уже записана/);
 assert.equal(store.cancel(reservation.id,'wrong'),false);
 assert.equal(store.cancel(reservation.id,reservation.token),true);
 assert.equal(store.list(date).find(s=>s.id==='chess').slots[0].booked,0);store.close();
});
test('capacity is enforced and invalid data is rejected',()=>{
 const store=createStore(':memory:');const cap=sections.find(s=>s.id==='chess').capacity;
 for(let i=0;i<cap;i++)store.book({...form,email:`user${i}@example.com`});
 assert.throws(()=>store.book({...form,email:'last@example.com'}),/мест больше нет/);
 assert.throws(()=>store.book({...form,date:'2000-01-01'}),/Некорректная/);
 assert.throws(()=>store.book({...form,time:'21:00'}),/Некорректная/);
 assert.equal(times.at(-1),'19:30');store.close();
});
test('booking and lesson creation reject an already started slot',()=>{
 const store=createStore(':memory:');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const oldNow=Date.now;
 try {
  Date.now=()=>new Date(`${today}T10:00:00+03:00`).getTime();
  assert.throws(()=>store.book({date:today,section:'chess',time:'09:00',name:'Иван Иванов',group:'БПИ-23',email:'ivan@example.com'}),/начавшееся/);
  assert.throws(()=>store.createLesson({date:today,section:'chess',time:'09:00',title:'Шахматы',capacity:10},42),/прошедшее/);
 } finally {Date.now=oldNow;store.close();}
});
