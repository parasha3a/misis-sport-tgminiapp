import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createStore } from './slots.js';
import { verifyTelegramInitData, isTeacher } from './telegram-auth.js';
import { schedule, newsChannelUrl } from './config.js';

const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/assets/misis-mark.svg', ['assets/misis-mark.svg', 'image/svg+xml']],
  ['/assets/hero-track.png', ['assets/hero-track.png', 'image/png']],
  ['/assets/sport-logo.png', ['assets/sport-logo.png', 'image/png']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/js/app.js', ['js/app.js', 'text/javascript; charset=utf-8']],
  ['/js/api.js', ['js/api.js', 'text/javascript; charset=utf-8']],
  ['/js/storage.js', ['js/storage.js', 'text/javascript; charset=utf-8']],
  ['/js/theme.js', ['js/theme.js', 'text/javascript; charset=utf-8']],
  ['/js/dates.js', ['js/dates.js', 'text/javascript; charset=utf-8']],
]);
const root = new URL('../public/', import.meta.url);
const dataRoot = new URL('../data/', import.meta.url);

export function createHandler(initialStore) {
 let store = initialStore;
 return async function handler(req, res) {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/api/session') {
    const user=verifyTelegramInitData(req.headers?.['x-telegram-init-data'],process.env.TELEGRAM_BOT_TOKEN);
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify({telegram:!!user,teacher:isTeacher(user)}));return;
  }
  if (path === '/api/slots' || path === '/api/bookings' || path.startsWith('/api/teacher/')) {
    try {
      let result;
      const user = verifyTelegramInitData(req.headers?.['x-telegram-init-data'],process.env.TELEGRAM_BOT_TOKEN);
      if (path.startsWith('/api/teacher/') && !isTeacher(user)) {res.writeHead(403,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({error:'Доступ только для преподавателей.'}));return;}
      store ||= createStore();
      if (path === '/api/teacher/lessons' && req.method === 'GET') result=store.teacherLessons(user.id);
      else if (path === '/api/teacher/roster' && req.method === 'GET') result=store.roster(new URL(req.url,'http://localhost').searchParams.get('lesson'),user.id);
      else if ((path === '/api/teacher/lessons' || path === '/api/teacher/attendance') && req.method === 'POST') {
        let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw new Error('Слишком большой запрос.');}
        const body=JSON.parse(raw);
        if(path === '/api/teacher/lessons') result=store.createLesson(body,user.id);
        else {store.markAttendance(body.lessonId,body.bookingId,body.present,user.id);result={ok:true};}
      }
      else if (path === '/api/slots' && req.method === 'GET') result = store.list(new URL(req.url, 'http://localhost').searchParams.get('date'));
      else if (path === '/api/bookings' && (req.method === 'POST' || req.method === 'DELETE')) {
        let raw=''; for await (const chunk of req) { raw += chunk; if (raw.length > 4096) throw new Error('Слишком большой запрос.'); }
        const body = JSON.parse(raw);
        if(req.method === 'POST') result = store.book(body,user);
        else { if(typeof body.id !== 'string' || typeof body.token !== 'string' || !/^[a-f0-9]{32}$/.test(body.id) || !/^[a-f0-9]{48}$/.test(body.token)) throw new Error('Некорректные данные записи.'); result = {cancelled:store.cancel(body.id,body.token)}; }
      } else { res.writeHead(405, {Allow:path === '/api/slots' ? 'GET' : 'POST, DELETE'}); res.end(); return; }
      res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}); res.end(JSON.stringify(result));
    } catch (error) { res.writeHead(400, {'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify({error:error instanceof SyntaxError ? 'Некорректный запрос.' : error.message})); }
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return;
  }
  try {
    let body, type;
    if (path === '/api/config') {
      let username = (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '');
      if (!/^[A-Za-z0-9_]{5,32}$/.test(username)) username = '';
      body = JSON.stringify({ telegram_bot_username: username, newsChannelUrl, schedule });
      type = 'application/json; charset=utf-8';
    } else if (path === '/api/classes') {
      body = await readFile(new URL('classes.json', dataRoot));
      type = 'application/json; charset=utf-8';
    } else if (files.has(path)) {
      const [file, contentType] = files.get(path);
      body = await readFile(new URL(file, root)); type = contentType;
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Не найдено'); return;
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Ошибка сервера');
  }
}

}

export const handler = createHandler();

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT || 8000);
  const host = process.env.HOST || '127.0.0.1';
  createServer(handler).listen(port, host, () => console.log(`Сервер запущен: ${host}:${port}`));
}
