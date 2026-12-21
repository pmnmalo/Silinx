// core/file-bytes.js (#9291, #9292): a file's text only when it gives the same bytes back, else its bytes. Checked
// against node's Buffer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { exactText, bytesBeside, sameBytes, textOfBytes, sameEncoding, exactly, isBytes } from '../core/file-bytes.js';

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

test('#9321 textOfBytes, sameEncoding: every byte of a file that is not UTF-8 has a character of its own, and comes back; the accents and the Windows quotes are theirs', () => {
  const all = Uint8Array.from({ length: 256 * 80 }, (_, i) => i % 256), t = textOfBytes(all);
  assert.equal(new Set(t).size, 256);
  assert.deepEqual(sameEncoding(t, all), { data: all });
  assert.equal(textOfBytes(u8('sele\xe7\xe3o', 'latin1')), 'sele\xe7\xe3o');
  assert.equal(textOfBytes(Uint8Array.from([0x93, 0x61, 0x94, 0x80])), '\u201ca\u201d\u20ac');
  assert.equal(textOfBytes(u8('\ufeffsele\xe7\xe3o \u2713')), '\ufeffsele\xe7\xe3o \u2713');
});

test('#9321 sameEncoding: UTF-8 and new files as UTF-8; Latin-1 alone takes no Windows character; the first character that does not fit', () => {
  const lat = u8('\xe7', 'latin1');
  assert.deepEqual(sameEncoding('\xe3', null), { data: '\xe3' });
  assert.deepEqual(sameEncoding('\xe3', u8('\xe7')), { data: '\xe3' });
  assert.deepEqual(sameEncoding(lat, lat), { data: lat });
  assert.deepEqual(sameEncoding('\xe3a', lat), { data: u8('\xe3a', 'latin1') });
  assert.deepEqual(sameEncoding('a\u20ac', lat), { data: 'a\u20ac', converted: '\u20ac' });
  assert.deepEqual(sameEncoding('\xe3\u20ac', Uint8Array.from([0x93])), { data: Uint8Array.from([0xe3, 0x80]) });
  assert.equal(sameEncoding('a\u{1f600}', lat).converted, '\u{1f600}');
  assert.deepEqual([exactly('\xe3'), exactly(lat)], [u8('\xe3'), lat]);
});

test('#9321 sameEncoding: a text whose Latin-1 bytes would be read back as UTF-8, as another text, is written in UTF-8', () => {
  const was = u8('\xc3\xa3 \xe7', 'latin1'), text = '-- \xc3\xa3';   // (its last other accent removed)
  const { data, converted } = sameEncoding(text, was);
  assert.deepEqual([data, converted], [text, undefined]);
  assert.equal(textOfBytes(exactly(data)), text);
});
