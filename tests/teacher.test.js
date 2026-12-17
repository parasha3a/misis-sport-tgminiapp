import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createStore } from '../src/slots.js';
import { verifyTelegramInitData, isTeacher } from '../src/telegram-auth.js';

const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+86400000));
function signed(token,user,authDate) {const p=new URLSearchParams({auth_date:String(authDate),user:JSON.stringify(user)});const data=[...p.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');const secret=createHmac('sha256','WebAppData').update(token).digest();p.set('hash',createHmac('sha256',secret).update(data).digest('hex'));return p.toString();}
test('telegram signature, expiration and teacher allowlist',()=>{const token='secret',now=Date.now(),raw=signed(token,{id:42},Math.floor(now/1000));assert.equal(verifyTelegramInitData(raw,token,now).id,42);assert.equal(isTeacher({id:42},'10, 42'),true);assert.equal(isTeacher({id:43},'10,42'),false);assert.equal(verifyTelegramInitData(raw+'%20',token,now),null);assert.equal(verifyTelegramInitData(raw,token,now+90000000),null);});
test('teacher lesson, capacity and attendance ownership',()=>{const store=createStore(':memory:');const lesson=store.createLesson({date,section:'chess',time:'09:00',title:'Шахматы',capacity:1},42);assert.equal(store.teacherLessons(42).length,1);assert.equal(store.teacherLessons(43).length,0);const b=store.book({date,section:'chess',time:'09:00',name:'Иван Иванов',group:'БПИ-23',email:'ivan@example.com'});assert.equal(store.list(date).find(s=>s.id==='chess').slots[0].title,'Шахматы');assert.throws(()=>store.book({date,section:'chess',time:'09:00',name:'Анна Иванова',group:'БПИ-23',email:'anna@example.com'}),/мест больше нет/);assert.throws(()=>store.roster(lesson.id,43),/не найдено/);assert.throws(()=>store.markAttendance(lesson.id,b.id,true,43),/не найдено/);store.markAttendance(lesson.id,b.id,true,42);assert.equal(store.roster(lesson.id,42)[0].present,1);store.markAttendance(lesson.id,b.id,false,42);assert.equal(store.roster(lesson.id,42)[0].present,0);store.close();});
test('reminders require verified Telegram identity and persist until sent',()=>{const store=createStore(':memory:');const data={date,section:'gym',time:'09:00',name:'Иван Иванов',group:'БПИ-23',email:'ivan@example.com',reminder:true};assert.throws(()=>store.book(data),/Telegram/);const b=store.book(data,{id:55});assert.equal(store.dueReminders(new Date('2100-01-01')).length,1);assert.equal(store.dueReminders(new Date('2100-01-01'))[0].telegram_id,55);store.markReminderSent(b.id);assert.equal(store.dueReminders(new Date('2100-01-01')).length,0);store.close();});

test('teacher endpoints deny unverified requests',async()=>{const {handler}=await import('../src/server.js');let status,body;await handler({url:'/api/teacher/lessons',method:'GET',headers:{}},{writeHead(s){status=s;},end(b){body=b;}});assert.equal(status,403);assert.match(JSON.parse(body).error,/преподавателей/);});
test('teacher roster distinguishes confirmed Telegram identity from unconfirmed website bookings',()=>{
 const store=createStore(':memory:');
 const lesson=store.createLesson({date,section:'chess',time:'09:00',title:'Шахматы',capacity:8},42);
 const online=store.book({date,section:'chess',time:'09:00',name:'Анна Соколова',group:'БПИ-23',email:'anna@example.com'});
 const telegram=store.book({date,section:'chess',time:'09:00',name:'Иван Иванов',group:'БПИ-23',email:'ivan@example.com'},{id:55});
 const roster=store.roster(lesson.id,42);
 assert.equal(roster.find(s=>s.id===online.id).telegramVerified,0);
 assert.equal(roster.find(s=>s.id===telegram.id).telegramVerified,1);
 store.markAttendance(lesson.id,online.id,true,42);
 assert.equal(store.roster(lesson.id,42).find(s=>s.id===online.id).present,1);
 assert.equal(store.list(date).find(s=>s.id==='chess').slots[0].booked,2);
 store.close();
});
