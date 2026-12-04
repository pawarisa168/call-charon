// Builds with Vite, then inlines the CSS and JS so the whole app is one HTML file.
import {execSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
execSync('npx vite build', {stdio: 'inherit'});
let html = readFileSync('dist/index.html', 'utf8');
html = html.replace(/<script type="module" crossorigin src="\/(assets\/[^"]+\.js)"><\/script>/, (_, f) =>
  `<script type="module">${readFileSync('dist/' + f, 'utf8').replace(/<\/script/gi, '<\/script')}</script>`);
html = html.replace(/<link rel="stylesheet" crossorigin href="\/(assets\/[^"]+\.css)">/, (_, f) =>
  `<style>${readFileSync('dist/' + f, 'utf8')}</style>`);
if (/src="\/assets|href="\/assets/.test(html)) throw new Error('an asset was not inlined');
writeFileSync('ticket-check.html', html);
console.log('wrote ticket-check.html', (html.length / 1024).toFixed(1) + ' KB');
