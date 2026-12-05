// adopt-style.js's writePage (#6926): a print view's page written into its window, its <style> elements adopted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writePage } from '../web/js/adopt-style.js';

// a window's document as writePage uses it: what is written, the sheets adopted (their text, in order)
function fakeWindow() {
  class CSSStyleSheet { replaceSync(css) { this.css = css; } }
  const doc = { written: '', adoptedStyleSheets: [], open() {}, write(h) { this.written += h; }, close() {} };
  doc.defaultView = { CSSStyleSheet, document: doc };
  return doc.defaultView;
}
const sheets = w => w.document.adoptedStyleSheets.map(s => s.text);

test('writePage: a page\'s <style> elements adopted in their order, the rest written', () => {
  const w = fakeWindow();
  writePage(w, '<html><head><style>a { color: red; }</style><STYLE media="print">b {}</STYLE></head><body>x</body></html>');
  assert.equal(w.document.written, '<html><head></head><body>x</body></html>');
  assert.deepEqual(sheets(w), ['a { color: red; }', 'b {}']);
});

test('writePage: no <style> left when removing one joins another\'s halves (#7294)', () => {
  const w = fakeWindow();
  writePage(w, '<p><sty<style>a {}</style>le>b {}</style></p><sty<sty<style></style>le></style>le>c {}</style>');
  assert.doesNotMatch(w.document.written, /<style/i);
  assert.equal(w.document.written, '<p></p>');
  assert.deepEqual(sheets(w), ['a {}', '', 'b {}', '', 'c {}']);
});

test('writePage: a page with no <style> written as it is, nothing adopted', () => {
  const w = fakeWindow();
  writePage(w, '<p>style</p><stylesheet>');
  assert.equal(w.document.written, '<p>style</p><stylesheet>');
  assert.deepEqual(sheets(w), []);
});
