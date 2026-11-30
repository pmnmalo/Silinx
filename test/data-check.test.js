// A data file's check (#6475, core/data-check.js): JSON's errors by line and column with the same messages in every
// engine, its verdict JSON.parse's (the reference) on every JSON file of the repository and on mutations of them; a key
// set twice warned; TOML's lines (keys, values, tables, multi-line strings), CircuitPython's settings.toml's warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { dataOf, dataName, checkData } from '../core/data-check.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const json = (t) => checkData(t, 'd.json', 'json').map((d) => `${d.severity}:${d.line}:${d.col}: ${d.message}`);
const toml = (t, f = 'pico/settings.toml') => checkData(t, f, 'toml').map((d) => `${d.severity}:${d.line}:${d.col}: ${d.message}`);

test('dataOf, dataName', () => {
  assert.equal(dataOf('a/b.json'), 'json');
  assert.equal(dataOf('A.JSON'), 'json');
  assert.equal(dataOf('pico/settings.toml'), 'toml');
  assert.equal(dataOf('top.ucf'), null);
  assert.equal(dataOf(undefined), null);
  assert.equal(dataName('json'), 'JSON');
  assert.equal(dataName('toml'), 'TOML');
});

test('JSON: its errors, by line and column, the same messages everywhere; a key twice warned; an empty file', () => {
  assert.deepEqual(json('{ "a": 1, "b": [1, 2] }\n'), []);
  assert.deepEqual(json(''), []);
  assert.deepEqual(json('  \n'), []);
  assert.deepEqual(json('{\n  "a": 1,\n}\n'), ["error:3:1: a ',' before '}': JSON has no trailing comma"]);
  assert.deepEqual(json('[1, 2,]'), ["error:1:7: a ',' before ']': JSON has no trailing comma"]);
  assert.deepEqual(json("{ 'a': 1 }"), ["error:1:3: a key (a string in double quotes) expected, not '''"]);
  assert.deepEqual(json('{ "a": \'x\' }'), ["error:1:8: a string in single quotes: JSON's are in double quotes"]);
  assert.deepEqual(json('{ "a" 1 }'), ["error:1:7: ':' expected after the key 'a', not '1'"]);
  assert.deepEqual(json('{ "a": 1 "b": 2 }'), ["error:1:10: ',' or '}' expected, not '\"'"]);
  assert.deepEqual(json('{ "a": "x\n}'), ["error:1:8: a string not closed: its '\"' missing"]);
  assert.deepEqual(json('{ "a": tru }'), ["error:1:8: a value expected (a string, a number, an object, an array, true, false or null), not 't'"]);
  assert.deepEqual(json('{ "a": 01 }'), ["error:1:8: a value expected (a string, a number, an object, an array, true, false or null), not '0'"]);
  assert.deepEqual(json('{ "a": "\\x" }'), ["error:1:9: not an escape of JSON: '\\x'"]);
  assert.deepEqual(json('{ "a": 1 } x'), ["error:1:12: the file goes on after its value: 'x'"]);
  assert.deepEqual(json('{ "a": '), ['error:1:8: a value expected, not the end of the file']);
  assert.deepEqual(json('{\n  "a": 1,\n  "a": 2\n}'), ["warning:3:3: the key 'a' set twice (first at line 2): the last one is read"]);
  // (a warning and then an error: the error first)
  assert.deepEqual(json('{ "a": 1, "a": 2, }'), ["error:1:19: a ',' before '}': JSON has no trailing comma", "warning:1:11: the key 'a' set twice (first at line 1): the last one is read"]);
});

test('JSON: its verdict JSON.parse\'s on every JSON file of the repository and 20 mutations of each', () => {
  const files = execFileSync('git', ['ls-files', '*.json'], { cwd: ROOT }).toString().trim().split('\n')
    .filter((f) => fs.statSync(path.join(ROOT, f)).size < 300000);
  assert.ok(files.length > 100, String(files.length));
  const CH = ['{', '}', '[', ']', ',', ':', '"', 'x', '1', ' ', "'", '\\', '-', '.'];
  let seed = 1;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const parses = (t) => { try { JSON.parse(t); return true; } catch { return false; } };
  const clean = (t) => !checkData(t, 'f.json', 'json').some((d) => d.severity === 'error');
  for (const f of files) {
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.equal(clean(t), parses(t), f);
    for (let k = 0; k < 20; k++) {
      const p = Math.floor(rnd() * Math.min(t.length, 2000));
      const m = t.slice(0, p) + CH[Math.floor(rnd() * CH.length)] + t.slice(p + (rnd() < 0.5 ? 1 : 0));
      if (m.trim()) assert.equal(clean(m), parses(m), `${f} at ${p}`);
    }
  }
});

test('TOML: keys, values, tables, comments; its errors; a multi-line string; CircuitPython\'s settings.toml\'s warnings', () => {
  const ok = '# the Wi-Fi\nCIRCUITPY_WIFI_SSID = "home" # its name\nCIRCUITPY_WEB_API_PORT = 80\nflag = true\nf = 1.5\nd = 2024-01-02\na = [1, 2]\ns = \'lit\'\n';
  assert.deepEqual(toml(ok), []);
  assert.deepEqual(toml(''), []);
  assert.deepEqual(toml('X = 1\r\nY = 2\r\n'), []);
  assert.deepEqual(toml('A = 1\nA = 2\nB = "open\nC = hello\nD =\n  just words\n[bad\n'), [
    "error:2:1: the key 'A' set twice (first at line 1)",
    'error:3:1: a string not closed: its " missing',
    'error:4:1: not a value of TOML: hello (a string is in quotes)',
    "error:5:1: a value expected after 'D ='",
    'error:6:3: not a line of TOML: a key = value, a [table] or a # comment',
    "error:7:1: a table's name not closed: its ']' missing",
  ]);
  // (CircuitPython's settings.toml: a table's keys and a triple-quoted string not read)
  assert.deepEqual(toml('A = 1\nW = """a\nb"""\n[extra]\nk = 1\n'), [
    'warning:2:1: CircuitPython reads no triple-quoted string: write it on one line in "…"',
    'warning:4:1: CircuitPython reads only the keys before the first table: those under [extra] are not read',
  ]);
  // (another TOML file: a multi-line string and a table as TOML has them; a key again in another table)
  assert.deepEqual(toml('W = """a\nb = "c\nd"""\n[t]\nW = 1\n[u]\nW = 2\nW = 3\n', 'cfg/x.toml'), ["error:8:1: the key 'W' set twice (first at line 7)"]);
});
