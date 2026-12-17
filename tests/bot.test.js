import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, nextReminder, createBot } from '../src/bot.js';
import { handler } from '../src/server.js';

const item = { id: 1, sport: 'Волейбол', day: 'Понедельник', time: '10:00', place: 'Зал', coach: 'Тренер' };
const callback = action => ({ callback_query: { id: 'q', from: { id: 42 }, message: { chat: { id: 42, type: 'private' } }, data: `${action}:1` } });

test('reminders follow Moscow time and roll over to the next week', () => {
  assert.equal(nextReminder(item, new Date('2026-12-14T05:00:00Z')), '2026-12-14T06:00:00.000Z');
  assert.equal(nextReminder(item, new Date('2026-12-14T06:00:00Z')), '2026-12-21T06:00:00.000Z');
});
test('booking and reminders can be enabled and cancelled', async () => {
  const db = openDatabase(':memory:'), bot = createBot(db, async () => true, async () => [item]);
  await bot.handle(callback('book')); await bot.handle(callback('remind'));
  assert.deepEqual({ ...db.prepare('SELECT booked,reminder FROM selections').get() }, { booked: 1, reminder: 1 });
  await bot.handle(callback('unbook')); await bot.handle(callback('unremind'));
  assert.deepEqual({ ...db.prepare('SELECT booked,reminder FROM selections').get() }, { booked: 0, reminder: 0 }); db.close();
});
test('due reminder sends once, advances, and failed delivery is retried', async () => {
  const db = openDatabase(':memory:'), calls = [];
  let fail = true;
  const bot = createBot(db, async (...args) => { if (fail) throw new Error('offline'); calls.push(args); }, async () => [item]);
  const now = new Date('2026-12-14T06:00:00Z');
  db.prepare('INSERT INTO selections VALUES (42,1,0,1,?)').run(now.toISOString());
  await bot.sendDue(now);
  assert.equal(db.prepare('SELECT next_reminder FROM selections').get().next_reminder, now.toISOString());
  fail = false; await bot.sendDue(now); await bot.sendDue(now);
  assert.equal(calls.length, 1);
  assert.equal(db.prepare('SELECT next_reminder FROM selections').get().next_reminder, '2026-12-21T06:00:00.000Z'); db.close();
});
test('server serves JSON and blocks private files', async () => {
  async function request(url) { let status, headers, body; await handler({ url, method: 'GET' }, { writeHead(s, h) { status = s; headers = h; }, end(b) { body = b; } }); return { status, headers, body }; }
  const home = await request('/'); assert.equal(home.status, 200); assert.match(String(home.body), /МИСИС/);
  const data = await request('/api/classes'); assert.equal(data.status, 200); assert.ok(JSON.parse(data.body).length > 0);
  assert.equal((await request('/data/telegram.sqlite3')).status, 404);
  assert.equal((await request('/bot.js')).status, 404);
  assert.equal((await request('/%2e%2e/data/telegram.sqlite3')).status, 404);
  assert.equal((await request('/api/config')).status, 200);
});
