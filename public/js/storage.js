/** Настройки и данные записей в постоянном хранилище браузера. */
const bookingKey = 'misis-sport-slot-bookings-v1';
const themeKey = 'misis-sport-theme';
const sectionKey = 'misis-sport-section';
export function readBookings() {
  try { const data = JSON.parse(localStorage.getItem(bookingKey) || '[]'); return Array.isArray(data) ? data : []; }
  catch { return []; }
}
export function saveBookings(bookings) { localStorage.setItem(bookingKey, JSON.stringify(bookings)); }
export function readTheme() { try { return localStorage.getItem(themeKey) === 'dark'; } catch { return false; } }
export function saveTheme(dark) { try { localStorage.setItem(themeKey, dark ? 'dark' : 'light'); } catch {} }
export function readSection() { try { return localStorage.getItem(sectionKey) || 'gym'; } catch { return 'gym'; } }
export function saveSection(section) { try { localStorage.setItem(sectionKey, section); } catch {} }
