// adepttool's USB endpoints on the local server (#9550): scripts/adepttool-silinx.patch, whose device.py holds the whole file
// as context, gives adepttool's own (with only the interface's claim, the patch's before) and the patched one, both run on a
// simulated board (test/fixtures/adept-usb-fake.py): the Basys2's traffic the same, the Cypress FX2's endpoints, others
// refused; then what the server says of a refusal and of an adepttool installed before (server/adepttool-usb.js).
// (Python 3 needed for the patch's: skipped without it, as test/ila-board.test.js's.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { oldAdepttoolWarning, unknownEndpoints } from '../server/adepttool-usb.js';

const at = rel => fileURLToPath(new URL(rel, import.meta.url));
const PY = ['python3', 'python'].map(c => spawnSync(c, ['-c', 'import sys; print(sys.executable if sys.version_info[0] == 3 else "")'], { encoding: 'utf8' }).stdout?.trim()).find(Boolean) || '';
const skip = !PY && 'no Python 3 here';
const UNKNOWN = 'the board\'s USB endpoints are not those of a Digilent Adept that Silinx knows (found 1 OUT (bulk, 64 bytes), 1 IN (bulk, 64 bytes), 5 OUT (bulk, 512 bytes)): nothing was sent to it';

let tmp;
const src = v => path.join(tmp, v), file = v => path.join(src(v), 'adepttool', 'device.py');
before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-adepttool-usb-'));
  const patch = fs.readFileSync(at('../scripts/adepttool-silinx.patch'), 'utf8').replace(/\r\n/g, '\n');
  const [, hunk] = /^\+\+\+ b\/adepttool\/device\.py\n@@ -1,\d+ \+1,\d+ @@.*\n([\s\S]*?)^diff --git /m.exec(patch);   // (one hunk, from line 1)
  const side = drop => hunk.split('\n').filter(l => l && l[0] !== drop).map(l => l.slice(1)).join('\n') + '\n';
  // (adepttool's as Silinx installed it before: the interface claimed)
  const old = side('+').replace('    def start(self):\n', '    def start(self):\n        self.dev.claimInterface(0)\n');
  for (const [v, text] of [['old', old], ['new', side('-')]]) { fs.mkdirSync(path.dirname(file(v)), { recursive: true }); fs.writeFileSync(file(v), text); }
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (v, layout) => {
  const r = spawnSync(PY, [at('./fixtures/adept-usb-fake.py'), file(v), layout], { encoding: 'utf8' });
  assert.equal(r.stderr, '');
  return JSON.parse(r.stdout);
};

test('#9550 the Basys2: every USB call as before the endpoints came from the descriptor', { skip }, () => {
  const old = run('old', 'basys2'), now = run('new', 'basys2');
  assert.deepEqual(now, old);
  assert.deepEqual([now.error, now.read], [null, ['0102', '01020304']]);
  assert.deepEqual(now.calls.slice(0, 9), ['control e1 28', 'control e2 16', 'control e4 12', 'control e6 2', 'control e7 8', 'control e9 4', 'claim 0', 'out 01 0700030000000000', 'in 82 14']);
  assert.ok(now.calls.includes('stream 03 1234') && now.calls.includes('stream 84 4'));
});

test('#9550 the Cypress FX2\'s endpoints (the Nexys2\'s by the protocol\'s notes): commands on 1, data on 2 and 6; the old one fails', { skip }, () => {
  const now = run('new', 'fx2'), to = { '01': '01', 82: '81', '03': '02', 84: '86' };
  assert.deepEqual([now.error, now.read], [null, ['0102', '01020304']]);
  // the Basys2's calls, on the other endpoints
  assert.deepEqual(now.calls, run('old', 'basys2').calls.map(c => c.replace(/^(out|in|stream) (\w\w)/, (m, w, e) => `${w} ${to[e]}`)));
  assert.equal(run('old', 'fx2').error, 'RuntimeError: LIBUSB_ERROR_NOT_FOUND: endpoint 82');
});

test('#9550 other endpoints: refused with what was found, no interface claimed and no command sent; in Portuguese', { skip }, async () => {
  const r = run('new', 'other');
  assert.equal(r.error, `UnknownEndpointsError: ${UNKNOWN}`);
  assert.deepEqual(r.calls.filter(c => !c.startsWith('control')), []);
  assert.match(run('new', 'none').error, /\(found none\): nothing was sent to it$/);
  globalThis.localStorage = { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} };
  const { t, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  assert.equal(t(UNKNOWN), 'os endpoints USB da placa não são os de um Digilent Adept que o Silinx conheça (encontrados: 1 OUT (bulk, 64 bytes), 1 IN (bulk, 64 bytes), 5 OUT (bulk, 512 bytes)): nada lhe foi enviado');
  assert.equal(t(oldAdepttoolWarning(src('old'), 'nexys2')), 'WARNING: o adepttool instalado usa os endpoints USB da Basys2 em todas as placas, e outra placa pode não responder: instale-o de novo com scripts/install-adepttool.sh');
});

test('#9550 the refusal read from a Python traceback; an adepttool installed before warned of, but with a Basys2', () => {
  assert.equal(unknownEndpoints(`Traceback (most recent call last):\n  File "x.py", line 1, in start\nadepttool.device.UnknownEndpointsError: ${UNKNOWN}\n`), UNKNOWN);
  assert.equal(unknownEndpoints('usb1.USBErrorNotFound: LIBUSB_ERROR_NOT_FOUND [-5]'), null);
  const W = 'WARNING: the adepttool installed uses the Basys2\'s USB endpoints on every board, and another board may not answer: install it again with scripts/install-adepttool.sh';
  assert.equal(oldAdepttoolWarning(src('old'), 'nexys2'), W);
  assert.equal(oldAdepttoolWarning(src('old')), W, 'the board not known');
  assert.equal(oldAdepttoolWarning(src('old'), 'basys2'), null);
  assert.equal(oldAdepttoolWarning(src('new'), 'nexys2'), null);
  assert.equal(oldAdepttoolWarning(path.join(tmp, 'nowhere'), 'nexys2'), null);
});
