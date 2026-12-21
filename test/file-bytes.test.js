// core/file-bytes.js (#9291, #9292): a file's text only when it gives the same bytes back, else its bytes. Checked
// against node's Buffer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { exactText, bytesBeside, sameBytes, textOfBytes, isBytes } from '../core/file-bytes.js';

const u8 = (t, enc = 'utf8') => Uint8Array.from(Buffer.from(t, enc));
test('exactText: UTF-8 as its text, a byte order mark kept; Latin-1, a NUL, a cut sequence: null', () => {
  for (const t of ['', 'a\r\nb', 'seleção ✓', '\ufeffx', 'a real \ufffd']) { assert.equal(exactText(u8(t)), t); assert.deepEqual(u8(exactText(u8(t))), u8(t)); }
  for (const b of [u8('seleção', 'latin1'), u8('a\0b'), u8('ç').slice(0, 1), Uint8Array.from([0xed, 0xa0, 0x80])]) assert.equal(exactText(b), null);
});

test('bytesBeside: the bytes when the text is not enough (or left its byte order mark out), null when it is, or when they are another content\'s', () => {
  const lat = u8('ação', 'latin1');
  assert.equal(bytesBeside(textOfBytes(lat), lat), lat);
  assert.equal(bytesBeside('x', u8('x')), null);
  const bom = u8('\ufeffx');
  assert.equal(bytesBeside('x', bom), bom);
  assert.equal(bytesBeside('\ufeffx', bom), null);
  assert.equal(bytesBeside('x', u8('y')), null);
  assert.equal(bytesBeside('x', null), null);
  assert.equal(bytesBeside('x', undefined), null);
});

test('sameBytes, isBytes', () => {
  assert.equal(sameBytes(u8('ab'), u8('ab')), true);
  assert.equal(sameBytes(null, null), true);
  for (const [a, b] of [[u8('ab'), u8('ac')], [u8('ab'), u8('a')], [null, u8('')], [u8(''), null]]) assert.equal(sameBytes(a, b), false);
  assert.deepEqual([u8('a'), Buffer.from('a'), 'a', null, [97]].map(isBytes), [true, true, false, false, false]);
});
