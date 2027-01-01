// Writes version.js, a fingerprint of the app's files. Phones compare it to notice an update.
// Run "npm run stamp" after every change, before publishing. A test fails when it was forgotten.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
export function stamp() {
  const hash = createHash('sha256');
  for (const f of readdirSync(root).filter(f => /\.(js|css|html)$/.test(f) && f !== 'version.js').sort()) hash.update(f).update(readFileSync(new URL(f, root), 'utf8').replace(/\r\n/g, '\n'));
  return `export default '${hash.digest('hex').slice(0, 12)}';\n`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('version.js', root), stamp());
