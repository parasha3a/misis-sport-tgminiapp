import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/slots.js';
import { createBot, openDatabase } from '../src/bot.js';
const tomorrow = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+86400000));
function callback(user,action,id){return {callback_query:{id:'query',from:{id:user},message:{chat:{id:user,type:'private'}},data:`${action}:${id}`}};}
test('student manages only own Mini App bookings, reminders and cancellation',async()=>{
 const store=createStore(':memory:'), db=openDatabase(':memory:'),calls=[];const bot=createBot(db,async(method,payload)=>{calls.push({method,payload});},async()=>[],store);
 const b=store.book({date:tomorrow,section:'chess',time:'09:00',name:'Иван Иванов',group:'БПИ-23',email:'ivan@example.com'},{id:42});
 await bot.handle({message:{chat:{id:42,type:'private'},from:{id:42},text:'/bookings'}});assert.ok(calls.some(c=>c.payload.text?.includes('Шахматы')));
 await bot.handle(callback(43,'sc',b.id));assert.equal(store.studentBookings(42).length,1);assert.ok(calls.some(c=>c.payload.text==='Запись не найдена.'));
 await bot.handle(callback(42,'sr',b.id));assert.equal(store.studentBookings(42)[0].reminder,1);
 await bot.handle(callback(42,'sr',b.id));assert.equal(store.studentBookings(42)[0].reminder,0);
 await bot.handle(callback(42,'sc',b.id));assert.equal(store.studentBookings(42).length,0);store.close();db.close();
});
test('teacher can open own roster and mark attendance, other teachers cannot',async()=>{
 const previous=process.env.TEACHER_TELEGRAM_IDS;process.env.TEACHER_TELEGRAM_IDS='55,56';
 try{const store=createStore(':memory:'), db=openDatabase(':memory:'),calls=[];const bot=createBot(db,async(method,payload)=>calls.push({method,payload}),async()=>[],store);const lesson=store.createLesson({date:tomorrow,section:'chess',time:'09:00',title:'Шахматы',capacity:8},55);const b=store.book({date:tomorrow,section:'chess',time:'09:00',name:'Иван Иванов',group:'БПИ-23',email:'ivan@example.com'},{id:42});
 await bot.handle(callback(56,'at',b.id));assert.equal(store.roster(lesson.id,55)[0].present,0);
 await bot.handle({message:{chat:{id:55,type:'private'},from:{id:55},text:'/lessons'}});assert.ok(calls.some(c=>c.payload.text?.includes('Записано: 1/8')));
 await bot.handle(callback(55,'tl',lesson.id));assert.ok(calls.some(c=>c.payload.text?.includes('Иван Иванов')));
 await bot.handle(callback(55,'at',b.id));assert.equal(store.roster(lesson.id,55)[0].present,1);store.close();db.close();
 }finally{if(previous===undefined)delete process.env.TEACHER_TELEGRAM_IDS;else process.env.TEACHER_TELEGRAM_IDS=previous;}
});
test('student receives channel invitation on bot start',async()=>{
 const store=createStore(':memory:'), db=openDatabase(':memory:'),calls=[];
 const bot=createBot(db,async(method,payload)=>calls.push({method,payload}),async()=>[],store);
 await bot.handle({message:{chat:{id:42,type:'private'},from:{id:42},text:'/start'}});
 const invitation=calls.find(c=>c.method==='sendMessage' && c.payload.reply_markup?.inline_keyboard?.[0]?.[0]?.url==='https://t.me/sportmisis');
 assert.ok(invitation);assert.match(invitation.payload.text,/Подпишитесь/);store.close();db.close();
});
