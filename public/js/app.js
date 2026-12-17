import { createApi } from './api.js';
import { readBookings, saveBookings, readSection, saveSection } from './storage.js';
import { setupTheme } from './theme.js';
import { moscowDate, addDays, formatDate, endTime } from './dates.js';

setupTheme(document.querySelector('#theme-toggle'));
const $ = s => document.querySelector(s);
const telegramApp = window.Telegram?.WebApp;
const telegramInitData = telegramApp?.initData || '';
if (telegramInitData) { telegramApp.ready(); telegramApp.expand(); }
let telegramSession = {telegram:false,teacher:false};
let sections = [], active = readSection(), chosen = null, requestNumber = 0, bookings = readBookings();
const request = createApi(telegramInitData);
let scheduleConfig;
const slotEnd = time => endTime(time, scheduleConfig.durationMinutes);
function el(tag,text,cls) {const node=document.createElement(tag);if(text!=null) node.textContent=text;if(cls)node.className=cls;return node;}
const icons = {
 gym: '<path d="M4 10v4m3-7v10m3-8v6m4-6v6m3-8v10m3-7v4M2 12h20"/>',
 games: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.5 5.5c4 3.5 4 9.5 0 13M18.5 5.5c-4 3.5-4 9.5 0 13"/>',
 chess: '<path d="M6 20h13M7 17h11l-2-3 1-3-3-5-3-1-2-2-1 4-2 2 2 3 3-1-1 3-3 3z"/><circle cx="12.5" cy="8.5" r=".5"/>',
 fitness: '<circle cx="12" cy="7" r="3"/><path d="M6 20v-1a6 6 0 0 1 12 0v1M4 13a3 3 0 1 1 2-5M20 13a3 3 0 1 0-2-5M2 20v-1a5 5 0 0 1 3-4.6M22 20v-1a5 5 0 0 0-3-4.6"/>'
};
function renderTabs() {const root=$('#sections');root.replaceChildren();for(const section of sections){const b=el('button',null,'section-tab'+(active===section.id?' active':''));b.type='button';b.setAttribute('aria-pressed',String(active===section.id));const icon=el('span',null,'tab-icon');icon.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[section.id] || ''}</svg>`;b.append(icon,el('strong',section.name));b.addEventListener('click',()=>{active=section.id;saveSection(active);renderTabs();renderSlots();});root.append(b);}}
function renderSlots() {const root=$('#classes');root.replaceChildren();const section=sections.find(x=>x.id===active);if(!section){root.append(el('p','Нет доступных занятий на выбранную дату.','empty'));return;}$('#section-title').textContent=section.name;$('#section-description').textContent=`${formatDate($('#date').value)} · ${section.description}`;if(!section.slots.length){root.append(el('p','Нет доступного времени на выбранную дату.','empty'));return;}for(const slot of section.slots){const full=slot.booked>=slot.capacity;const started=new Date(`${$('#date').value}T${slot.time}:00+03:00`).getTime()<=Date.now();const card=el('article',null,'slot'+(full||started?' is-full':''));const detail=el('div',null,'slot-detail');if(slot.title)detail.append(el('div',slot.title,'slot-title'));detail.append(el('div',`${slot.time} – ${slotEnd(slot.time)}`,'slot-time'),el('div',`${slot.booked} из ${slot.capacity} записаны`,'slot-info'));const line=el('div',null,'progress');const bar=el('span');bar.style.width=`${Math.min(100,slot.booked/slot.capacity*100)}%`;line.append(bar);detail.append(line);const button=el('button',started?'Запись закрыта':full?'Мест нет':'Записаться','slot-button');button.type='button';button.disabled=full||started;button.addEventListener('click',()=>{chosen={section:section.id,sectionName:section.name,time:slot.time,date:$('#date').value};$('#selected').textContent=`${section.name} · ${formatDate(chosen.date)} · ${slot.time}–${slotEnd(slot.time)}`;$('#error').textContent='';$('#dialog').showModal();});card.append(detail,button);root.append(card);}}

let currentRequest;
async function load() {
 const sequence=++requestNumber;
 currentRequest?.abort();
 currentRequest=new AbortController();
 const selectedDate=$('#date').value;
 $('#classes').textContent='Загружаем расписание…';
 for(const button of document.querySelectorAll('#sections button')) button.disabled=true;
 try {
  const result=await request(`/api/slots?date=${encodeURIComponent(selectedDate)}`, {signal:currentRequest.signal});
  if(sequence!==requestNumber)return;
  if(!Array.isArray(result))throw new Error('Сервер вернул некорректное расписание.');
  sections=result;
  if(!sections.some(section=>section.id===active))active=sections[0]?.id || '';
  renderTabs();renderSlots();
 } catch(e) {
  if(e.name !== 'AbortError' && sequence===requestNumber) {sections=[];renderTabs();$('#classes').replaceChildren(el('p',`Не удалось загрузить расписание: ${e.message}`,'empty'));}
 }
}
const date=$('#date');
let windowStart = '';
function renderDates(direction = '') {
 const strip=$('#date-strip');strip.classList.remove('slide-next','slide-prev');strip.replaceChildren();
 for(let i=0;i<7;i++) {const value=addDays(windowStart,i);if(value>date.max)break;const d=new Date(`${value}T00:00:00Z`);const day=new Intl.DateTimeFormat('ru-RU',{weekday:'short',timeZone:'UTC'}).format(d).replace('.','');const label=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'}).format(d).replace('.','');const b=el('button',null,'date-button'+(value===date.value?' active':''));b.type='button';b.setAttribute('aria-pressed',String(value===date.value));b.setAttribute('aria-label',formatDate(value));b.append(el('strong',day),el('span',label));b.addEventListener('click',()=>{date.value=value;renderDates();load();});strip.append(b);}
 if(direction) { void strip.offsetWidth; strip.classList.add(direction === 'next' ? 'slide-next' : 'slide-prev'); }
 $('#prev-week').disabled=windowStart<=date.min;$('#next-week').disabled=addDays(windowStart,7)>date.max;
}
$('#prev-week').addEventListener('click',()=>{windowStart=addDays(windowStart,-7);if(windowStart<date.min)windowStart=date.min;renderDates('prev');});
$('#next-week').addEventListener('click',()=>{windowStart=addDays(windowStart,7);renderDates('next');});
date.addEventListener('change',()=>{if(!date.value || date.value<date.min || date.value>date.max)return;windowStart=date.value;renderDates();load();});
$('#refresh').addEventListener('click',()=> scheduleConfig ? load() : initialize());$('.close').addEventListener('click',()=>$('#dialog').close());
$('#form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;const name=form.elements.name.value.trim(),group=form.elements.group.value.trim(),email=form.elements.email.value.trim();if(name.length<2||group.length<2||!form.elements.email.validity.valid||!email){$('#error').textContent='Укажите имя и группу (минимум 2 символа) и корректную почту.';return;}const button=form.querySelector('[type=submit]');button.disabled=true;$('#error').textContent='';try{const b=await request('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...chosen,name,group,email,reminder:form.elements.reminder.checked})});bookings.push(b);try{saveBookings(bookings);}catch{await request('/api/bookings',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:b.id,token:b.token})});bookings.pop();throw new Error('Не удалось сохранить запись в браузере. Проверьте настройки хранилища.');}form.reset();$('#dialog').close();$('#booking-status').textContent='Вы записаны на занятие. Данные сохранены на сервере.';await load();}catch(e){$('#error').textContent=e.message;}finally{button.disabled=false;}});
async function loadTeacherLessons() {
 const root=$('#teacher-lessons');root.replaceChildren();
 try { const lessons=await request('/api/teacher/lessons');if(!lessons.length){root.append(el('p','Пока нет созданных занятий.','teacher-empty'));return;}
  for(const item of lessons){const row=el('div',null,'teacher-lesson'),info=el('div');info.append(el('strong',item.title),el('p',`${formatDate(item.date)} · ${item.time}`));const button=el('button','Посещаемость','refresh');button.type='button';button.addEventListener('click',()=>showRoster(item));row.append(info,button);root.append(row);}
 } catch(e){root.append(el('p',e.message,'teacher-empty'));}
}
async function showRoster(lesson) {
 const root=$('#teacher-roster');root.replaceChildren(el('h3',`Посещаемость: ${lesson.title}`));
 try {const roster=await request(`/api/teacher/roster?lesson=${encodeURIComponent(lesson.id)}`);if(!roster.length){root.append(el('p','Пока никто не записался.','teacher-empty'));return;}
  for(const group of [{verified:true,title:'Подтверждённые через Telegram'},{verified:false,title:'Без подтверждения Telegram'}]) {
   const students=roster.filter(student=>!!student.telegramVerified===group.verified);if(!students.length)continue;
   root.append(el('h4',`${group.title} · ${students.length}`,'roster-group'));
   for(const student of students){const label=el('label',null,'roster-row'),checkbox=el('input');checkbox.type='checkbox';checkbox.checked=!!student.present;const text=el('span');text.append(el('strong',student.name),el('small',student.studentGroup));checkbox.addEventListener('change',async()=>{checkbox.disabled=true;try{await request('/api/teacher/attendance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lessonId:lesson.id,bookingId:student.id,present:checkbox.checked})});}catch(e){checkbox.checked=!checkbox.checked;$('#teacher-status').textContent=e.message;}finally{checkbox.disabled=false;}});label.append(text,checkbox);root.append(label);}
  }
 }catch(e){root.append(el('p',e.message,'teacher-empty'));}
}
async function initTelegram() {
 if(!telegramInitData)return;
 try {telegramSession=await request('/api/session');if(telegramSession.telegram)$('#reminder-option').hidden=false;
  if(telegramSession.teacher){$('#teacher-panel').hidden=false;const field=$('#lesson-form').elements.date;field.min=date.min;field.max=date.max;field.value=date.value;await loadTeacherLessons();}
 }catch{ /* Расписание доступно без Telegram. */ }
}
$('#lesson-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;$('#teacher-status').textContent='';try{await request('/api/teacher/lessons',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:form.elements.title.value,date:form.elements.date.value,section:form.elements.section.value,time:form.elements.time.value,capacity:form.elements.capacity.value})});$('#teacher-status').textContent='Занятие создано.';form.elements.title.value='';await loadTeacherLessons();await load();}catch(err){$('#teacher-status').textContent=err.message;}finally{button.disabled=false;}});
async function initialize() {
 $('#classes').textContent='Загружаем настройки…';
 try {
  const config=await request('/api/config');
  if(!config?.schedule || !Array.isArray(config.schedule.sections) || !Array.isArray(config.schedule.times)) throw new Error('Некорректные настройки расписания.');
  scheduleConfig=config.schedule;
  date.min=moscowDate();date.max=addDays(date.min,scheduleConfig.bookingDaysAhead);date.value=date.min;date.disabled=false;windowStart=date.min;
  const form=$('#lesson-form');
  form.elements.section.replaceChildren(...scheduleConfig.sections.map(section=>{const option=el('option',section.name);option.value=section.id;return option;}));
  form.elements.time.replaceChildren(...scheduleConfig.times.map(time=>{const option=el('option',time);option.value=time;return option;}));
  $('#reminder-label').textContent=`Напомнить в Telegram за ${scheduleConfig.reminderMinutes} мин. до занятия`;
  const news=$('#news-link');if(typeof config.newsChannelUrl==='string' && /^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\/?$/.test(config.newsChannelUrl)){news.href=config.newsChannelUrl;news.hidden=false;}
  renderDates();initTelegram();load();
 } catch(e) { $('#classes').replaceChildren(el('p',`Не удалось загрузить настройки: ${e.message} Нажмите «Обновить».`,'empty')); }
}
initialize();
