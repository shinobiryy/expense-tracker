import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const names = [...file('theme.js').match(/colors = \{(.*?)\}/)[1].matchAll(/(\w+):/g)].map(m => m[1]);
const vars = text => Object.fromEntries([...text.matchAll(/--([\w-]+): (#\w+);/g)].map(m => [m[1], m[2]]));
const blocks = [...file('colors.css').matchAll(/([^{}/]+)\{([^}]*)\}/g)].map(m => [m[1].trim(), vars(m[2])]);
const light = n => blocks.find(([s]) => s.endsWith(`[data-color=${n}]`) && !s.includes('mode'))[1];
const dark = n => ({ ...light(n), ...blocks.find(([s]) => s.endsWith(`[data-color=${n}]`) && s.includes('mode'))[1] });
const glow = h => h.slice(1, 7).match(/../g).map(x => parseInt(x, 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((t, c, i) => t + c * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [x, y] = [glow(a), glow(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };

test('every color has all its shades and stays readable', () => {
  assert.equal(names.length, 12);
  for (const n of names) {
    assert.deepEqual(Object.keys(light(n)), Object.keys(light('green')), n);
    assert.deepEqual(Object.keys(dark(n)), Object.keys(dark('green')), n);
    for (const [what, a, b] of [
      ['link', light(n).accent, '#ffffff'], ['link on page', light(n).accent, '#f5f5f7'], ['link on tint', light(n).accent, light(n).tint],
      ['dark link', dark(n).accent, '#1c1c1e'], ['dark link on tint', dark(n).accent, dark(n).tint],
      ['button', light(n).btn1, '#ffffff'], ['dark button', dark(n).btn1, '#ffffff'], ['soft text', light(n).soft, light(n).top],
    ]) assert.ok(contrast(a, b) >= 4.5, `${n} ${what}: ${contrast(a, b).toFixed(2)}`);
  }
});
test('the app shows no address of the site or its code', () => {
  for (const f of ['app.js', 'dashboard.js', 'index.html', 'sync.js', 'manifest.json', 'google/Code.gs']) assert.doesNotMatch(file(f), /github|target="_blank"|\b(confirm|prompt|alert)\(/i, f);
});
test('styles use only colors that exist, and the offline copy has every file', () => {
  const known = new Set([...(file('colors.css') + file('styles.css')).matchAll(/--([\w-]+):/g)].map(m => m[1]));
  for (const [, v] of file('styles.css').matchAll(/var\(--([\w-]+)/g)) assert.ok(known.has(v) || ['axis', 'shape'].includes(v), v);
  for (const f of ['theme.js', 'colors.css', 'styles.css']) assert.ok(file('sw.js').includes(`'${f}'`), f);
});
