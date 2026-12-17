import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { schedule } from './config.js';

export const sections = schedule.sections;
export const times = schedule.times;
const dbPath = fileURLToPath(new URL('../data/bookings.sqlite3', import.meta.url));
export function createStore(path = dbPath) {
 const db = new DatabaseSync(path);
 db.exec(`CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, cancel_token TEXT NOT NULL, date TEXT NOT NULL, section TEXT NOT NULL, time TEXT NOT NULL, name TEXT NOT NULL, student_group TEXT NOT NULL, email TEXT NOT NULL, UNIQUE(date, section, time, email));
 CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, date TEXT NOT NULL, section TEXT NOT NULL, time TEXT NOT NULL, title TEXT NOT NULL, capacity INTEGER NOT NULL, teacher_id INTEGER NOT NULL, UNIQUE(date,section,time));
 CREATE TABLE IF NOT EXISTS attendance (lesson_id TEXT NOT NULL, booking_id TEXT NOT NULL, present INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(lesson_id,booking_id));
 CREATE TABLE IF NOT EXISTS booking_reminders (booking_id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL, due_at TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS booking_owners (booking_id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL);
 INSERT OR IGNORE INTO booking_owners(booking_id,telegram_id) SELECT booking_id,telegram_id FROM booking_reminders;`);
 function today() { return new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()); }
 function validDate(date) {
   if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
   const start = Date.parse(today()+'T00:00:00Z'), target = Date.parse(date+'T00:00:00Z');
   return Number.isFinite(target) && new Date(target).toISOString().slice(0,10) === date && target >= start && target < start + (schedule.bookingDaysAhead + 1)*86400000;
 }
 function counts(date) { return db.prepare('SELECT section,time,COUNT(*) AS count FROM bookings WHERE date=? GROUP BY section,time').all(date); }
 function list(date) {
   if (!validDate(date)) throw new Error(`Выберите дату в течение ближайших ${schedule.bookingDaysAhead} дней.`);
   const rows = counts(date), lessons = db.prepare('SELECT * FROM lessons WHERE date=?').all(date);
   return sections.map(section => ({ ...section, slots: times.map(time => {const lesson=lessons.find(x=>x.section===section.id && x.time===time);return {time,booked: rows.find(row=>row.section===section.id && row.time===time)?.count || 0,capacity:lesson?.capacity ?? section.capacity,title:lesson?.title || ''};}) }));
 }
 function book(data, user = null) {
   const {date,section,time} = data || {};
   const info = sections.find(s=>s.id===section);
   const name=typeof data?.name==='string'?data.name.trim():'';
   const group=typeof data?.group==='string'?data.group.trim():'';
   const email=typeof data?.email==='string'?data.email.trim().toLowerCase():'';
   if (!validDate(date) || !info || !times.includes(time)) throw new Error('Некорректная дата, секция или время.');
   if (new Date(`${date}T${time}:00+03:00`).getTime() <= Date.now()) throw new Error('Запись на начавшееся занятие закрыта.');
   if (name.length<2 || name.length>80 || group.length<2 || group.length>40 || email.length>100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Укажите имя, группу и корректную почту.');
   // One process, synchronous SQLite transaction: the capacity check and insert are atomic.
   db.exec('BEGIN IMMEDIATE');
   try {
     const count=db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE date=? AND section=? AND time=?').get(date,section,time).n;
     const lesson=db.prepare('SELECT capacity FROM lessons WHERE date=? AND section=? AND time=?').get(date,section,time);
     if(count >= (lesson?.capacity ?? info.capacity)) throw new Error('Свободных мест больше нет.');
     if(db.prepare('SELECT 1 FROM bookings WHERE date=? AND section=? AND time=? AND email=?').get(date,section,time,email)) throw new Error('Эта почта уже записана на выбранный слот.');
     const id=randomBytes(16).toString('hex'), token=randomBytes(24).toString('hex');
     db.prepare('INSERT INTO bookings VALUES (?,?,?,?,?,?,?,?)').run(id,token,date,section,time,name,group,email);
     if (user) db.prepare('INSERT INTO booking_owners VALUES (?,?)').run(id,user.id);
     if (data.reminder === true) {
       if (!user) throw new Error('Для напоминания откройте приложение через Telegram.');
       const due=new Date(`${date}T${time}:00+03:00`).getTime()-schedule.reminderMinutes*60000;
       if (due <= Date.now()) throw new Error('Напоминание доступно не позже чем за установленное время до начала.');
       db.prepare('INSERT INTO booking_reminders VALUES (?,?,?,0)').run(id,user.id,new Date(due).toISOString());
     }
     db.exec('COMMIT');
     return {id,token,date,section,sectionName:info.name,time,name,group};
   } catch(e) { db.exec('ROLLBACK'); throw e; }
 }
 function cancel(id,token) {
   const found=db.prepare('SELECT id FROM bookings WHERE id=? AND cancel_token=?').get(id,token);if(!found)return false;
   db.exec('BEGIN IMMEDIATE');try {db.prepare('DELETE FROM booking_reminders WHERE booking_id=?').run(id);db.prepare('DELETE FROM booking_owners WHERE booking_id=?').run(id);db.prepare('DELETE FROM attendance WHERE booking_id=?').run(id);db.prepare('DELETE FROM bookings WHERE id=?').run(id);db.exec('COMMIT');return true;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 function createLesson(data,teacherId) {
   const {date,section,time}=data || {}, title=typeof data?.title==='string'?data.title.trim():'', capacity=Number(data?.capacity);
   if(!validDate(date) || !sections.some(s=>s.id===section) || !times.includes(time) || title.length<2 || title.length>80 || !Number.isInteger(capacity) || capacity<1 || capacity>100) throw new Error('Проверьте название, дату, секцию, время и вместимость (1–100).');
   if(new Date(`${date}T${time}:00+03:00`).getTime() <= Date.now()) throw new Error('Нельзя создать занятие на прошедшее время.');
   db.exec('BEGIN IMMEDIATE');try {
     if(db.prepare('SELECT id FROM lessons WHERE date=? AND section=? AND time=?').get(date,section,time))throw new Error('В этом слоте занятие уже создано.');
     const count=db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE date=? AND section=? AND time=?').get(date,section,time).n;
     if(count>capacity)throw new Error('Вместимость меньше числа уже записанных.');
     const id=randomBytes(16).toString('hex');db.prepare('INSERT INTO lessons VALUES (?,?,?,?,?,?,?)').run(id,date,section,time,title,capacity,teacherId);db.exec('COMMIT');return {id,date,section,time,title,capacity};
   }catch(e){db.exec('ROLLBACK');throw e;}
 }
 function teacherLessons(teacherId) { return db.prepare('SELECT id,date,section,time,title,capacity FROM lessons WHERE teacher_id=? ORDER BY date DESC,time').all(teacherId); }
 function roster(lessonId,teacherId) {
   const lesson=db.prepare('SELECT * FROM lessons WHERE id=? AND teacher_id=?').get(lessonId,teacherId);if(!lesson)throw new Error('Занятие не найдено.');
   return db.prepare(`SELECT b.id,b.name,b.student_group AS studentGroup,COALESCE(a.present,0) AS present,CASE WHEN o.telegram_id IS NULL THEN 0 ELSE 1 END AS telegramVerified FROM bookings b LEFT JOIN attendance a ON a.booking_id=b.id AND a.lesson_id=? LEFT JOIN booking_owners o ON o.booking_id=b.id WHERE b.date=? AND b.section=? AND b.time=? ORDER BY b.name`).all(lessonId,lesson.date,lesson.section,lesson.time);
 }
 function markAttendance(lessonId,bookingId,present,teacherId) {
   if(typeof present!=='boolean')throw new Error('Некорректная отметка.');
   if(!roster(lessonId,teacherId).some(b=>b.id===bookingId))throw new Error('Запись не найдена.');
   db.prepare('INSERT INTO attendance VALUES (?,?,?) ON CONFLICT(lesson_id,booking_id) DO UPDATE SET present=excluded.present').run(lessonId,bookingId,Number(present));
 }
 function studentBookings(telegramId) {
   return db.prepare(`SELECT b.id,b.date,b.section,b.time,b.name,COALESCE(l.title,'') AS title,CASE WHEN r.booking_id IS NOT NULL AND r.sent=0 THEN 1 ELSE 0 END AS reminder FROM bookings b JOIN booking_owners o ON o.booking_id=b.id LEFT JOIN booking_reminders r ON r.booking_id=b.id LEFT JOIN lessons l ON l.date=b.date AND l.section=b.section AND l.time=b.time WHERE o.telegram_id=? AND b.date>=? ORDER BY b.date,b.time`).all(telegramId,today());
 }
 function setStudentReminder(bookingId,telegramId,enabled) {
   const item=db.prepare('SELECT b.date,b.time FROM bookings b JOIN booking_owners o ON o.booking_id=b.id WHERE b.id=? AND o.telegram_id=?').get(bookingId,telegramId);
   if(!item)throw new Error('Запись не найдена.');
   if(!enabled){db.prepare('DELETE FROM booking_reminders WHERE booking_id=?').run(bookingId);return;}
   const due=new Date(`${item.date}T${item.time}:00+03:00`).getTime()-schedule.reminderMinutes*60000;
   if(due<=Date.now())throw new Error('До начала осталось слишком мало времени для напоминания.');
   db.prepare('INSERT INTO booking_reminders VALUES (?,?,?,0) ON CONFLICT(booking_id) DO UPDATE SET telegram_id=excluded.telegram_id,due_at=excluded.due_at,sent=0').run(bookingId,telegramId,new Date(due).toISOString());
 }
 function cancelStudentBooking(bookingId,telegramId) {
   const booking=db.prepare('SELECT b.cancel_token FROM bookings b JOIN booking_owners o ON o.booking_id=b.id WHERE b.id=? AND o.telegram_id=?').get(bookingId,telegramId);
   if(!booking)throw new Error('Запись не найдена.');
   return cancel(bookingId,booking.cancel_token);
 }
 function toggleAttendanceForBooking(bookingId,teacherId) {
   const item=db.prepare(`SELECT l.id AS lesson_id, COALESCE(a.present,0) AS present FROM bookings b JOIN lessons l ON l.date=b.date AND l.section=b.section AND l.time=b.time LEFT JOIN attendance a ON a.lesson_id=l.id AND a.booking_id=b.id WHERE b.id=? AND l.teacher_id=?`).get(bookingId,teacherId);
   if(!item)throw new Error('Запись не найдена.');
   const present=!item.present;markAttendance(item.lesson_id,bookingId,present,teacherId);return present;
 }
 function dueReminders(now=new Date()) {return db.prepare(`SELECT r.booking_id,r.telegram_id,r.due_at,b.date,b.section,b.time FROM booking_reminders r JOIN bookings b ON b.id=r.booking_id WHERE r.sent=0 AND r.due_at<=?`).all(now.toISOString());}
 function markReminderSent(id) {db.prepare('UPDATE booking_reminders SET sent=1 WHERE booking_id=?').run(id);}
 return {list,book,cancel,createLesson,teacherLessons,roster,markAttendance,studentBookings,setStudentReminder,cancelStudentBooking,toggleAttendanceForBooking,dueReminders,markReminderSent,close:()=>db.close()};
}
