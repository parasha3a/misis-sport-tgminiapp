import { readTheme, saveTheme } from './storage.js';
export function setupTheme(button) {
  let dark = readTheme();
  function apply() {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? 'Включить светлую тему' : 'Включить тёмную тему');
  }
  apply();
  button.addEventListener('click', () => { dark = !dark; apply(); saveTheme(dark); });
}
