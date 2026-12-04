const THEME_KEY = 'ticket-web-theme';
const root = document.documentElement;
const toggle = document.querySelector('#theme-toggle');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const icons = {
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  dark: '<path d="M20.6 13.1A8.7 8.7 0 0 1 10.9 3.4 8.8 8.8 0 1 0 20.6 13.1Z"/>'
};
function applyTheme(theme) {
  const dark = theme === 'dark';
  root.dataset.theme = theme;
  toggle.setAttribute('aria-checked', String(dark));
  toggle.title = dark ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด';
  toggle.querySelector('.theme-label').textContent = dark ? 'มืด' : 'สว่าง';
  toggle.querySelector('.theme-icon').innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[theme]}</svg>`;
  document.querySelector('meta[name="theme-color"]').content = dark ? '#1b1b1f' : '#ffffff';
}
applyTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
toggle.addEventListener('click', () => {
  const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
});
systemTheme.addEventListener('change', event => {
  let saved;
  try { saved = localStorage.getItem(THEME_KEY); } catch {}
  if (saved !== 'light' && saved !== 'dark') applyTheme(event.matches ? 'dark' : 'light');
});
window.addEventListener('storage', event => {
  if (event.key === THEME_KEY) applyTheme(event.newValue === 'dark' || event.newValue === 'light'
    ? event.newValue : (systemTheme.matches ? 'dark' : 'light'));
});
// Match focus/anchor clearance to the actual toolbar height, including dashboard totals and open filters.
const toolbar = document.querySelector('.frozen-bar');
new ResizeObserver(() => {
  root.style.setProperty('--toolbar-height', `${Math.ceil(toolbar.getBoundingClientRect().height)}px`);
}).observe(toolbar);
