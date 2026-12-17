import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createHandler } from '../src/server.js';
import { createStore } from '../src/slots.js';

const tomorrow = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+86400000));
function request(handler,method,url,body) {
 const req=Readable.from(body === undefined ? [] : [JSON.stringify(body)]);req.url=url;req.method=method;req.headers={};
 return new Promise((resolve,reject)=>{
  const res={writeHead(status,headers){this.status=status;this.headers=headers;},end(raw){resolve({status:this.status,raw:String(raw ?? '')});}};
  handler(req,res).catch(reject);
 });
}
test('booking API validates, persists, protects cancellation and restores capacity',async()=>{
 const store=createStore(':memory:'), handler=createHandler(store), query=`/api/slots?date=${tomorrow}`;
 const list=()=>request(handler,'GET',query).then(r=>JSON.parse(r.raw));
 try {
  const base={date:tomorrow,section:'chess',time:'09:00',name:'Иван Иванов',group:'БПИ-23',email:'ivan@example.com'};
  let res=await request(handler,'POST','/api/bookings',{...base,email:'invalid'});assert.equal(res.status,400);
  assert.equal((await list()).find(s=>s.id==='chess').slots[0].booked,0);
  res=await request(handler,'POST','/api/bookings',base);assert.equal(res.status,200);const booking=JSON.parse(res.raw);
  assert.equal((await list()).find(s=>s.id==='chess').slots[0].booked,1);
  assert.equal((await request(handler,'POST','/api/bookings',base)).status,400);
  res=await request(handler,'DELETE','/api/bookings',{id:booking.id,token:'a'.repeat(48)});assert.equal(JSON.parse(res.raw).cancelled,false);
  res=await request(handler,'DELETE','/api/bookings',{id:booking.id,token:booking.token});assert.equal(JSON.parse(res.raw).cancelled,true);
  assert.equal((await list()).find(s=>s.id==='chess').slots[0].booked,0);
 } finally {store.close();}
});
test('API denies teacher access without Telegram authentication',async()=>{
 const store=createStore(':memory:'), handler=createHandler(store);
 try{const res=await request(handler,'GET','/api/teacher/lessons');assert.equal(res.status,403);}
 finally{store.close();}
});
test('public configuration matches the server schedule',async()=>{
 const store=createStore(':memory:'), handler=createHandler(store);
 try {const response=await request(handler,'GET','/api/config');assert.equal(response.status,200);const config=JSON.parse(response.raw);const slots=await request(handler,'GET',`/api/slots?date=${tomorrow}`);const sections=JSON.parse(slots.raw);assert.deepEqual(config.schedule.sections.map(s=>s.id),sections.map(s=>s.id));assert.deepEqual(config.schedule.times,sections[0].slots.map(s=>s.time));assert.match(config.newsChannelUrl,/^https:\/\/t\.me\//);}
 finally{store.close();}
});
