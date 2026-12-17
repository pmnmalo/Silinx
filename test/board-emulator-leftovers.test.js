// The Board Emulator's leftovers after its removal (#8183, #8051 phase 6b): no text the app shows names it (its console
// lines, the MCP's descriptions and answers: Try it's now), and its labels' translations are gone with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { literalsOf } from './js-literals.js';

const ROOT = new URL('..', import.meta.url);
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, t, LOCALES } = await import('../web/js/i18n.js');
await lateDictionaries;

test('#8183 no text of the app names the Board Emulator: its strings and templates (its comments may, as history)', () => {
  const files = execSync('git ls-files core server web bin packages/silinx-fpga/src', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => /\.m?js$/.test(f));
  const found = [];
  for (const f of files) {
    const { strings, templates } = literalsOf(fs.readFileSync(new URL(f, ROOT), 'utf8'));
    for (const s of [...strings, ...templates.map((p) => p.join('${…}'))]) if (/Board Emulator/.test(s)) found.push(`${f}: ${s.slice(0, 80)}`);
  }
  assert.deepEqual(found, []);
});

test('#8183 the Board Emulator\'s labels untranslated: its name, its tab\'s, its status line\'s zoom', () => {
  for (const k of ['Board Emulator', 'Emulator']) assert.equal(LOCALES.pt.strings[k], undefined, k);
  for (const s of ['Zoom 100 %', 'Zoom 50 % (fit)']) assert.equal(t(s), s);
  // (Try it's own still are: its touch strip's, a model's line)
  assert.equal(t('Switches and buttons'), 'Interruptores e botões');
});
