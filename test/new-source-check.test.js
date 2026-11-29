// core/ident.js's newSourceRefusal (#6271, in ident.js since #6379): New Source's file name and location checks, one for the interface and the MCP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSourceRefusal, fileNameRefusal, sourceLocation } from '../core/ident.js';

const BAD_NAME = 'Enter a valid file name (letters, digits, _ and -).';
const BUILD = 'build/ is written by Silinx itself.';

test('newSourceRefusal: good names and locations pass', () => {
  for (const [f, l] of [['top', 'src'], ['a_b-1', 'src/'], ['x', 'rtl/sub'], ['buildx', 'builder'], ['t', '  sim//  '], ['l1', 'labs']])
    assert.equal(newSourceRefusal(f, l), null, `${f} in ${l}`);
  assert.equal(newSourceRefusal('l1', 'labs/', { lab: true }), null);
});

test('newSourceRefusal: a bad file name, location, build/, a lab outside labs/', () => {
  for (const f of ['', '9a', '_a', 'a b', 'a.b', 'a/b', null, undefined]) assert.equal(newSourceRefusal(f, 'src'), BAD_NAME, String(f));
  for (const l of ['', '   ', '../out', 'src/../x', 'src/.git', '.hidden', 'a b', 'a//b', '/abs', 'c:\\x']) assert.equal(newSourceRefusal('top', l), 'Invalid location.', l);
  for (const l of ['build', 'build/', 'BUILD', 'Build/rtl', ' build/x/ ']) assert.equal(newSourceRefusal('top', l), BUILD, l);
  assert.equal(newSourceRefusal('l1', 'src', { lab: true }), 'A guided lab is in the labs folder: Location labs.');
  assert.equal(newSourceRefusal('9', 'build'), BAD_NAME, 'the name checked first');
});

test('fileNameRefusal, sourceLocation', () => {
  assert.equal(fileNameRefusal('ok'), null);
  assert.equal(fileNameRefusal('1'), BAD_NAME);
  assert.equal(sourceLocation('  src/rtl// '), 'src/rtl');
  assert.equal(sourceLocation(null), '');
});
