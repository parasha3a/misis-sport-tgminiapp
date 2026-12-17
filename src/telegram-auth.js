import { createHmac, timingSafeEqual } from 'node:crypto';

// Data supplied by the Telegram client is trusted only after signature and age checks.
export function verifyTelegramInitData(raw, token, now = Date.now()) {
 if (!token || typeof raw !== 'string' || raw.length > 8192) return null;
 const params = new URLSearchParams(raw);
 if (new Set(params.keys()).size !== [...params.keys()].length) return null;
 const hash = params.get('hash');
 if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;
 params.delete('hash');
 const data = [...params.entries()].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v])=>`${k}=${v}`).join('\n');
 const secret = createHmac('sha256','WebAppData').update(token).digest();
 const expected = createHmac('sha256',secret).update(data).digest();
 const actual = Buffer.from(hash,'hex');
 if (!timingSafeEqual(expected,actual)) return null;
 const authDate=Number(params.get('auth_date'));
 if (!Number.isSafeInteger(authDate) || authDate > Math.floor(now/1000)+60 || Math.floor(now/1000)-authDate>86400) return null;
 try { const user=JSON.parse(params.get('user')); return Number.isSafeInteger(user?.id) && user.id>0 ? {id:user.id} : null; } catch { return null; }
}
export function isTeacher(user, ids = process.env.TEACHER_TELEGRAM_IDS || '') {
 return !!user && ids.split(',').map(s=>s.trim()).some(id => /^\d+$/.test(id) && id === String(user.id));
}
