/*
 * Демо-режим для GitHub Pages. Pages отдаёт только статические файлы, поэтому
 * серверный REST API заменяется заглушкой: перехватывается fetch() к /api/*,
 * а записи хранятся в localStorage браузера. Правила проверки повторяют src/slots.js.
 * Файл подключается только в сборке для Pages (scripts/build-pages.mjs).
 */
(() => {
  const KEY = 'misis-sport-demo-bookings-v1';
  const realFetch = window.fetch.bind(window);
  let schedule;

  const loadSchedule = async () => schedule ||= await (await realFetch(new URL('demo/schedule.json', document.baseURI))).json();
  const readAll = () => { try { const d = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(d) ? d : []; } catch { return []; } };
  const writeAll = list => localStorage.setItem(KEY, JSON.stringify(list));
  const hex = bytes => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  const fail = (message, status = 400) => json({ error: message }, status);
  const pause = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
  });

  function validDate(date, cfg) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const start = Date.parse(today() + 'T00:00:00Z'), target = Date.parse(date + 'T00:00:00Z');
    return Number.isFinite(target) && new Date(target).toISOString().slice(0, 10) === date && target >= start && target < start + (cfg.bookingDaysAhead + 1) * 86400000;
  }

  function list(date, cfg) {
    if (!validDate(date, cfg)) return fail(`Выберите дату в течение ближайших ${cfg.bookingDaysAhead} дней.`);
    const all = readAll();
    return json(cfg.sections.map(section => ({
      ...section,
      slots: cfg.times.map(time => ({
        time, capacity: section.capacity, title: '',
        booked: all.filter(b => b.date === date && b.section === section.id && b.time === time).length,
      })),
    })));
  }

  function book(data, cfg) {
    const { date, section, time } = data || {};
    const info = cfg.sections.find(s => s.id === section);
    const name = typeof data?.name === 'string' ? data.name.trim() : '';
    const group = typeof data?.group === 'string' ? data.group.trim() : '';
    const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
    if (!validDate(date, cfg) || !info || !cfg.times.includes(time)) return fail('Некорректная дата, секция или время.');
    if (new Date(`${date}T${time}:00+03:00`).getTime() <= Date.now()) return fail('Запись на начавшееся занятие закрыта.');
    if (name.length < 2 || name.length > 80 || group.length < 2 || group.length > 40 || email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Укажите имя, группу и корректную почту.');
    const all = readAll(), same = all.filter(b => b.date === date && b.section === section && b.time === time);
    if (same.length >= info.capacity) return fail('Свободных мест больше нет.');
    if (same.some(b => b.email === email)) return fail('Эта почта уже записана на выбранный слот.');
    const id = hex(16), token = hex(24);
    all.push({ id, token, date, section, time, name, group, email });
    writeAll(all);
    return json({ id, token, date, section, sectionName: info.name, time, name, group });
  }

  function cancel(data) {
    if (typeof data?.id !== 'string' || typeof data?.token !== 'string') return fail('Некорректные данные записи.');
    const all = readAll(), left = all.filter(b => !(b.id === data.id && b.token === data.token));
    writeAll(left);
    return json({ cancelled: left.length !== all.length });
  }

  async function route(path, method, init, url) {
    const cfg = await loadSchedule();
    const body = () => { try { return JSON.parse(init.body || '{}'); } catch { return null; } };
    if (path === 'config' && method === 'GET') return json({ telegram_bot_username: '', newsChannelUrl: cfg.newsChannelUrl, schedule: cfg });
    if (path === 'session' && method === 'GET') return json({ telegram: false, teacher: false });
    if (path.startsWith('teacher/')) return fail('Доступ только для преподавателей.', 403);
    if (path === 'slots' && method === 'GET') return list(url.searchParams.get('date'), cfg);
    if (path === 'bookings' && method === 'POST') return book(body(), cfg);
    if (path === 'bookings' && method === 'DELETE') return cancel(body());
    return fail('Не найдено.', 404);
  }

  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const match = url.pathname.match(/\/api\/(.+)$/);
    if (!match) return realFetch(input, init);
    await pause(150, init.signal); // имитация сетевой задержки: видно состояние загрузки
    return route(match[1], (init.method || 'GET').toUpperCase(), init, url);
  };

  document.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div');
    bar.setAttribute('role', 'note');
    bar.style.cssText = 'position:sticky;top:0;z-index:50;padding:8px 14px;background:#0a1e64;color:#fff;font:13px/1.4 Arial,sans-serif;text-align:center';
    bar.append('Демо-версия: сервер заменён заглушкой, записи хранятся только в этом браузере. ');
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Сбросить данные';
    reset.style.cssText = 'margin-left:6px;padding:2px 10px;border:1px solid #37ebff;border-radius:6px;background:transparent;color:#37ebff;font:inherit;cursor:pointer';
    reset.addEventListener('click', () => { localStorage.removeItem(KEY); localStorage.removeItem('misis-sport-slot-bookings-v1'); location.reload(); });
    bar.append(reset);
    document.body.prepend(bar);
  });
})();
