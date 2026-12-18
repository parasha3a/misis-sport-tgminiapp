// Сборка статической демо-версии для GitHub Pages в папку _site.
// Исходный код приложения не изменяется: в копию index.html подключается заглушка API.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const out = new URL('../_site/', import.meta.url);
await rm(out, { recursive: true, force: true });
await cp(new URL('../public/', import.meta.url), out, { recursive: true });
await mkdir(new URL('demo/', out), { recursive: true });
await cp(new URL('../demo/mock-api.js', import.meta.url), new URL('demo/mock-api.js', out));
await cp(new URL('../config/schedule.json', import.meta.url), new URL('demo/schedule.json', out));

// Pages публикуется в подпапке /<репозиторий>/, поэтому абсолютные пути делаем относительными.
let html = await readFile(new URL('index.html', out), 'utf8');
const logo = 'src="/assets/misis-mark.svg"';
const entry = '<script type="module" src="js/app.js"></script>';
if (!html.includes(logo) || !html.includes(entry)) throw new Error('index.html изменился: проверьте scripts/build-pages.mjs');
html = html.replace(logo, 'src="assets/misis-mark.svg"').replace(entry, `<script src="demo/mock-api.js"></script>${entry}`);
await writeFile(new URL('index.html', out), html);
await writeFile(new URL('.nojekyll', out), '');
console.log('Готово: _site/ (демо для GitHub Pages)');
