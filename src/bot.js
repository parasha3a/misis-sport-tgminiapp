import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createStore, sections } from './slots.js';
import { isTeacher } from './telegram-auth.js';
import { schedule, newsChannelUrl } from './config.js';

const root = new URL('./', import.meta.url);
const days = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
const MS_HOUR = 3600000, MS_WEEK = 7 * 24 * MS_HOUR;

export function nextReminder(item, now = new Date()) {
  // Moscow is UTC+3; calculate with UTC methods to avoid the host's local timezone.
  const moscow = new Date(now.getTime() + 3 * MS_HOUR);
  const [hours, minutes] = item.time.split(':').map(Number);
  const targetDay = days.indexOf(item.day);
  if (targetDay < 0 || !Number.isInteger(hours) || !Number.isInteger(minutes)) throw new Error('Некорректное расписание');
  const start = Date.UTC(moscow.getUTCFullYear(), moscow.getUTCMonth(), moscow.getUTCDate(), hours, minutes) - 3 * MS_HOUR;
  let reminder = start + ((targetDay - moscow.getUTCDay() + 7) % 7) * 24 * MS_HOUR - MS_HOUR;
  if (reminder <= now.getTime()) reminder += MS_WEEK;
  return new Date(reminder).toISOString();
}

export function openDatabase(path = fileURLToPath(new URL('../data/telegram.sqlite3', root))) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS selections (chat_id INTEGER, class_id INTEGER, booked INTEGER NOT NULL DEFAULT 0, reminder INTEGER NOT NULL DEFAULT 0, next_reminder TEXT, PRIMARY KEY(chat_id, class_id));
    CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  return db;
}
export async function loadClasses() { return JSON.parse(await readFile(new URL('../data/classes.json', root), 'utf8')); }
export function createApi(token) {
  return async (method, payload) => {
    let result;
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(35000),
      });
      result = await response.json();
      if (!response.ok || !result.ok) throw new Error();
    } catch { throw new Error('Ошибка связи с Telegram API'); }
    return result.result;
  };
}
export function createBot(db, api, readClasses = loadClasses, slotStore = null) {
  async function send(chat, text, buttons) {
    const payload = { chat_id: chat, text };
    if (buttons) payload.reply_markup = { inline_keyboard: buttons };
    await api('sendMessage', payload);
  }
  async function handle(update) {
    if (update.message) {
      const msg = update.message;
      if (msg.chat?.type !== 'private') return;
      const chat = msg.chat.id, command = (msg.text || '').split(' ')[0].split('@')[0];
      if (msg.from?.id !== undefined && msg.from.id !== chat) return;
      if (slotStore && command === '/bookings') {
        const bookings=slotStore.studentBookings(chat);
        if(!bookings.length) { await send(chat, 'У вас нет предстоящих записей из Mini App. Откройте приложение, чтобы записаться.'); return; }
        await send(chat,'Ваши предстоящие записи:');
        for(const b of bookings) {const name=b.title || sections.find(s=>s.id===b.section)?.name || 'Занятие';await send(chat,`${name}\n${b.date}, ${b.time} (Москва)\nНапоминание: ${b.reminder ? 'включено' : 'выключено'}`,[[{text:b.reminder?'Выключить напоминание':`Напомнить за ${schedule.reminderMinutes} мин.`,callback_data:`sr:${b.id}`}],[{text:'Отменить запись',callback_data:`sc:${b.id}`}] ]);}
        return;
      }
      if (slotStore && (command === '/lessons' || command === '/today')) {
        if(!isTeacher({id:chat})) {await send(chat,'Эта команда доступна преподавателям.');return;}
        const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        const lessons=slotStore.teacherLessons(chat).filter(x=>command==='/today'?x.date===date:x.date>=date);
        if(!lessons.length){await send(chat,command==='/today'?'На сегодня занятий нет.':'У вас нет предстоящих занятий.');return;}
        await send(chat,command==='/today'?'Ваши занятия на сегодня:':'Ваши предстоящие занятия:');
        for(const lesson of lessons){const roster=slotStore.roster(lesson.id,chat),present=roster.filter(x=>x.present).length;await send(chat,`${lesson.title}\n${lesson.date}, ${lesson.time} (Москва)\nЗаписано: ${roster.length}/${lesson.capacity} · Присутствуют: ${present}`,[[{text:'Открыть список',callback_data:`tl:${lesson.id}`}]]);}
        return;
      }
      if (command === '/start' || command === '/help') {
        if (command === '/start' && !isTeacher({id:chat})) await send(chat, 'Подпишитесь на наш Telegram-канал, чтобы узнавать новости спорта и занятий.', [[{text:'Подписаться на канал',url:newsChannelUrl}]]);
        if (command === '/start' && /^https:\/\//.test(process.env.MINI_APP_URL || '')) await send(chat, 'Откройте приложение, чтобы записаться и управлять занятиями.', [[{text:'Открыть приложение', web_app:{url:process.env.MINI_APP_URL}}]]);
        await send(chat, 'МИСИС Спорт — учебный бот.\n\n/bookings — записи Mini App, напоминания и отмена\n/lessons — занятия преподавателя\n/today — занятия преподавателя на сегодня\n/schedule и /my — старое демонстрационное расписание\n/help — помощь\n\nДля записи откройте Mini App. Время указано по Москве.');
      } else if (command === '/schedule') {
        await send(chat, 'Расписание учебного проекта. Выберите занятие для записи или напоминания. Время московское.');
        for (const item of await readClasses()) await send(chat, `${item.sport}\n${item.day}, ${item.time} · ${item.place}\nТренер: ${item.coach}`, [[{ text: 'Записаться', callback_data: `book:${item.id}` }, { text: 'Напоминать', callback_data: `remind:${item.id}` }]]);
      } else if (command === '/my') {
        const selected = db.prepare('SELECT class_id, booked, reminder FROM selections WHERE chat_id=? AND (booked=1 OR reminder=1)').all(chat);
        const items = await readClasses();
        if (!selected.length) await send(chat, 'У вас пока нет записей и напоминаний. Откройте /schedule.');
        for (const row of selected) {
          const item = items.find(x => x.id === row.class_id); if (!item) continue;
          await send(chat, `${item.sport} · ${item.day}, ${item.time}\nЗапись: ${row.booked ? 'да' : 'нет'} · Напоминание: ${row.reminder ? 'включено' : 'выключено'}`, [[{ text: 'Отменить запись', callback_data: `unbook:${item.id}` }, { text: 'Выключить напоминание', callback_data: `unremind:${item.id}` }]]);
        }
      } else await send(chat, 'Используйте /schedule, чтобы выбрать занятие, или /my, чтобы управлять записями.');
    } else if (update.callback_query) {
      const cb = update.callback_query, chat = cb.message?.chat;
      if (chat?.type !== 'private' || chat.id !== cb.from?.id) { await api('answerCallbackQuery', { callback_query_id: cb.id, text: 'Откройте бота в личном чате.' }); return; }
      const shared=/^(sr|sc|tl|at):([a-f0-9]{32})$/.exec(cb.data || '');
      if(slotStore && shared) {
        const [,action,id]=shared;
        try {
          if(action==='sr') {const booking=slotStore.studentBookings(chat.id).find(b=>b.id===id);if(!booking)throw new Error('Запись не найдена.');slotStore.setStudentReminder(id,chat.id,!booking.reminder);await api('answerCallbackQuery',{callback_query_id:cb.id,text:booking.reminder?'Напоминание выключено.':'Напоминание включено.'});await send(chat.id,'Настройки изменены. Актуальный список — /bookings.');}
          if(action==='sc') {slotStore.cancelStudentBooking(id,chat.id);await api('answerCallbackQuery',{callback_query_id:cb.id,text:'Запись отменена.'});await send(chat.id,'Запись отменена. Список записей — /bookings.');}
          if(action==='tl') {
            if(!isTeacher({id:chat.id}))throw new Error('Доступ только для преподавателей.');
            const lesson=slotStore.teacherLessons(chat.id).find(x=>x.id===id);if(!lesson)throw new Error('Занятие не найдено.');
            const roster=slotStore.roster(id,chat.id);await api('answerCallbackQuery',{callback_query_id:cb.id});
            if(!roster.length){await send(chat.id,'На занятие пока никто не записался.');return;}
            await send(chat.id,`${lesson.title} · ${lesson.date}, ${lesson.time}\nНажмите на кнопку, чтобы изменить отметку.`);
            for(const group of [{verified:true,title:'Подтверждённые через Telegram'},{verified:false,title:'Без подтверждения Telegram'}]) {
              const students=roster.filter(student=>!!student.telegramVerified===group.verified);if(!students.length)continue;
              await send(chat.id,`${group.title} · ${students.length}`);
              for(const student of students)await send(chat.id,`${student.name} · ${student.studentGroup}\n${student.present?'Присутствует':'Не отмечен(а)'}`,[[{text:student.present?'Снять отметку':'Отметить присутствие',callback_data:`at:${student.id}`}] ]);
            }
          }
          if(action==='at') {if(!isTeacher({id:chat.id}))throw new Error('Доступ только для преподавателей.');const present=slotStore.toggleAttendanceForBooking(id,chat.id);await api('answerCallbackQuery',{callback_query_id:cb.id,text:present?'Присутствие отмечено.':'Отметка снята.'});await send(chat.id,'Отметка изменена. Актуальный список — /lessons.');}
        } catch(e) {await api('answerCallbackQuery',{callback_query_id:cb.id,text:e.message || 'Не удалось выполнить действие.'});}
        return;
      }
      const match = /^(book|unbook|remind|unremind):(\d+)$/.exec(cb.data || '');
      const item = match && (await readClasses()).find(x => x.id === Number(match[2]));
      if (!item) { await api('answerCallbackQuery', { callback_query_id: cb.id, text: 'Занятие недоступно.' }); return; }
      const action = match[1];
      db.prepare('INSERT OR IGNORE INTO selections(chat_id,class_id) VALUES (?,?)').run(chat.id, item.id);
      if (action === 'book' || action === 'unbook') db.prepare('UPDATE selections SET booked=? WHERE chat_id=? AND class_id=?').run(Number(action === 'book'), chat.id, item.id);
      else db.prepare('UPDATE selections SET reminder=?,next_reminder=? WHERE chat_id=? AND class_id=?').run(Number(action === 'remind'), action === 'remind' ? nextReminder(item) : null, chat.id, item.id);
      const messages = { book: 'Запись сохранена в боте.', unbook: 'Запись отменена.', remind: 'Напоминание включено.', unremind: 'Напоминание выключено.' };
      await api('answerCallbackQuery', { callback_query_id: cb.id, text: messages[action] });
      await send(chat.id, `${item.sport}: ${messages[action]} Управление — /my.`);
    }
  }
  async function sendDue(now = new Date()) {
    const items = await readClasses();
    const rows = db.prepare('SELECT chat_id,class_id,next_reminder FROM selections WHERE reminder=1 AND next_reminder IS NOT NULL').all();
    for (const row of rows) {
      const item = items.find(x => x.id === row.class_id);
      if (!item || new Date(row.next_reminder) > now) continue;
      try { await send(row.chat_id, `Напоминание: скоро ${item.sport} — ${item.day}, ${item.time} (Москва), ${item.place}. Чтобы записаться, откройте /schedule. Это учебное расписание.`); }
      catch { console.warn('Не удалось отправить напоминание; повторим позже.'); continue; }
      db.prepare('UPDATE selections SET next_reminder=? WHERE chat_id=? AND class_id=?').run(nextReminder(item, now), row.chat_id, row.class_id);
    }
  }
  return { handle, sendDue };
}

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) { console.error('Укажите TELEGRAM_BOT_TOKEN. Инструкция — в README.md.'); process.exitCode = 1; return; }
  const db = openDatabase(), api = createApi(token), slotStore=createStore(), bot = createBot(db, api, loadClasses, slotStore);
  let offset = Number(db.prepare("SELECT value FROM state WHERE key='offset'").get()?.value || 0);
  console.log('Бот запущен. Для остановки нажмите Ctrl+C.');
  while (true) {
    try {
      await bot.sendDue();
      for (const reminder of slotStore.dueReminders()) {
        const section=sections.find(s=>s.id===reminder.section);
        try { await api('sendMessage',{chat_id:reminder.telegram_id,text:`Напоминание: ${section?.name || 'занятие'} — ${reminder.date}, ${reminder.time} (Москва). Скоро начало!`}); slotStore.markReminderSent(reminder.booking_id); }
        catch { console.warn('Не удалось отправить напоминание о записи; повторим позже.'); }
      }
      const updates = await api('getUpdates', { offset, timeout: 10, allowed_updates: ['message', 'callback_query'] });
      for (const update of updates) {
        await bot.handle(update); offset = update.update_id + 1;
        db.prepare("INSERT OR REPLACE INTO state(key,value) VALUES ('offset',?)").run(String(offset));
      }
    } catch { console.warn('Ошибка работы бота. Повтор через 10 секунд.'); await new Promise(resolve => setTimeout(resolve, 10000)); }
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
