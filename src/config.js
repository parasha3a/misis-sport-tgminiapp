import { readFileSync } from 'node:fs';

// Часовой пояс приложения фиксирован: Europe/Moscow (UTC+3).
const raw = JSON.parse(readFileSync(new URL('../config/schedule.json', import.meta.url), 'utf8'));
function invalid() { throw new Error('Проверьте конфигурацию config/schedule.json'); }
if (!Number.isInteger(raw.bookingDaysAhead) || raw.bookingDaysAhead < 1 || raw.bookingDaysAhead > 365 ||
    !Number.isInteger(raw.durationMinutes) || raw.durationMinutes < 1 || raw.durationMinutes > 720 ||
    !Number.isInteger(raw.reminderMinutes) || raw.reminderMinutes < 1 || raw.reminderMinutes > 1440 ||
    !Array.isArray(raw.times) || !raw.times.length || new Set(raw.times).size !== raw.times.length ||
    !raw.times.every(t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) && Number(t.slice(0,2))*60 + Number(t.slice(3,5)) + raw.durationMinutes <= 1440) ||
    !Array.isArray(raw.sections) || !raw.sections.length || new Set(raw.sections.map(s=>s.id)).size !== raw.sections.length ||
    !raw.sections.every(s => typeof s.id === 'string' && /^[a-z][a-z0-9_-]{0,30}$/.test(s.id) && typeof s.name === 'string' && s.name.trim() && typeof s.description === 'string' && Number.isInteger(s.capacity) && s.capacity >= 1 && s.capacity <= 100)) invalid();
const channel = process.env.NEWS_CHANNEL_URL || raw.newsChannelUrl;
let url;
try { url = new URL(channel); } catch { throw new Error('Некорректный NEWS_CHANNEL_URL'); }
if (url.protocol !== 'https:' || url.hostname !== 't.me' || url.port || url.username || url.password || !/^\/[A-Za-z0-9_]{5,32}\/?$/.test(url.pathname) || url.search || url.hash) throw new Error('NEWS_CHANNEL_URL должен быть HTTPS-ссылкой на публичный канал t.me');
export const schedule = Object.freeze({ ...raw, times:Object.freeze([...raw.times]), sections:Object.freeze(raw.sections.map(s=>Object.freeze({...s}))) });
export const newsChannelUrl = url.href;
