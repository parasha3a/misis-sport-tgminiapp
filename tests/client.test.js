import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../public/js/api.js';
import { readBookings, saveBookings, readSection, saveSection, readTheme, saveTheme } from '../public/js/storage.js';

test('client stores and restores bookings and preferences',()=>{
 const old=globalThis.localStorage, values=new Map();
 globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v))};
 try { const booking={id:'123',section:'gym'};saveBookings([booking]);saveSection('chess');saveTheme(true);assert.deepEqual(readBookings(),[booking]);assert.equal(readSection(),'chess');assert.equal(readTheme(),true);values.set('misis-sport-slot-bookings-v1','invalid');assert.deepEqual(readBookings(),[]); }
 finally {globalThis.localStorage=old;}
});
test('client API processes JSON, sends Telegram identity and handles failures',async()=>{
 const previous=globalThis.fetch;let seen;
 try {
  globalThis.fetch=async (url,options)=>{seen={url,options};return new Response('{"items":[1]}',{status:200,headers:{'Content-Type':'application/json'}})};
  const request=createApi('signed-data');assert.deepEqual(await request('/api/slots'),{items:[1]});assert.equal(seen.options.headers.get('X-Telegram-Init-Data'),'signed-data');
  globalThis.fetch=async()=>new Response('{"error":"Нет мест"}',{status:400});await assert.rejects(request('/api/bookings'),/Нет мест/);
  globalThis.fetch=async()=>new Response('unexpected',{status:502});await assert.rejects(request('/api/slots'),/некорректный ответ/);
  globalThis.fetch=async()=>{throw new TypeError('network')};await assert.rejects(request('/api/slots'),/связаться с сервером/);
 } finally {globalThis.fetch=previous;}
});
test('aborted requests preserve the AbortError for the interface',async()=>{
 const previous=globalThis.fetch;
 try{globalThis.fetch=async()=>{throw new DOMException('cancelled','AbortError')};await assert.rejects(createApi()('/api/slots'),e=>e.name==='AbortError');}
 finally{globalThis.fetch=previous;}
});
