// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A text report's document (#10568, web/js/status-line.js textReport): the power report's and a C source's synthesis
// report's, the text over the status line every viewer has, its lines counted, its fields after them; the names of a
// report left out of the translation, and the line's fields translated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { El, installDom } from './dom-stub.mjs';

installDom();
globalThis.localStorage ??= { getItem: () => null, setItem: () => {} };
// (the stand-in's elements have no style of their own)
Object.defineProperty(El.prototype, 'style', { configurable: true, get() { return this.styled ??= {}; }, set(v) { this.styled = v; } });
const { textReport } = await import('../web/js/status-line.js');
const { LOCALES } = await import('../web/js/i18n.js');
const fields = (el) => el.find('ds-f').map((f) => f.textContent ?? '');

test('#10568 a text report: its text, then its status line, its last line, with its lines and its fields', () => {
  const el = textReport('Power\n1 mW\n');
  assert.deepEqual([el.children.length, el.children[0].cls.has('report-text'), el.children[1].cls.has('doc-status')], [2, true, true]);
  assert.equal(el.children[0].textContent, 'Power\n1 mW\n');
  assert.deepEqual(fields(el), ['2 line(s)']);
  assert.equal(el.children[0].getAttribute('data-no-i18n'), null);
  const c = textReport('a\n\nb', { fields: ['Clock: 20 ns'], names: true });
  assert.deepEqual([fields(c), c.children[0].getAttribute('data-no-i18n')], [['3 line(s)', 'Clock: 20 ns'], '']);
});

test('#10568 its fields in Portuguese', () => {
  const pt = (s) => { const [re, to] = LOCALES.pt.patterns.find(([r]) => r.test(s)); return s.replace(re, to); };
  assert.deepEqual(['2 line(s)', 'Clock: 20 ns', 'Clock: 8.33 ns'].map(pt), ['2 linha(s)', 'Relógio: 20 ns', 'Relógio: 8.33 ns']);
});
