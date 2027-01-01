import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamp } from '../tools/stamp.mjs';

const file = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('the version matches the files, so phones notice the update (run "npm run stamp")', () => assert.equal(file('version.js'), stamp()));
test('the offline copy has the update files', () => { for (const f of ['update.js', 'version.js']) assert.ok(file('sw.js').includes(`'${f}'`), f); });
