export const moscowDate = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const addDays = (date, n) => {const d=new Date(`${date}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
export const formatDate = date => new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',weekday:'long',timeZone:'UTC'}).format(new Date(`${date}T00:00:00Z`));
export function endTime(time, durationMinutes) { const [h,m]=time.split(':').map(Number), total=h*60+m+durationMinutes; return `${String(Math.floor(total/60)).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`; }
