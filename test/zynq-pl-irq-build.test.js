// A Zynq's PL's interrupt built by the Silinx toolchain (#4692): the PL's top of a map with an interrupt (core/zynq-pl-top.js,
// fixedIo false) synthesized, placed, routed and written as a bitstream, no error and no warning; the module's request
// routed into the PS7's IRQF2P[0], the other 19 the constant 0's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { zynqPlTop } from '../core/zynq-pl-top.js';
import { normalizeRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-zynq-pl-irq-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;

const MAP = normalizeRegmap({ name: 'cnt_regs', bus: 'axi', irq: 'tick', registers: [{ name: 'ack', addr: 0, width: 1, access: 'wo', strobe: true }, { name: 'count', addr: 4, width: 16, access: 'ro' }] });
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'ack', dir: 'in', width: 1 }, { name: 'ack_wr', dir: 'in', width: 1 }, { name: 'count', dir: 'out', width: 16 },
  { name: 'tick', dir: 'out', width: 1 }, { name: 'led', dir: 'out', width: 1 }];
const TICKER = fs.readFileSync(path.join(ROOT, 'test/zynq-pl-irq.test.js'), 'utf8').split('vhdl: `')[1].split('`, verilog')[0];

test('#4692 the PL\'s interrupt built by the Silinx toolchain: its bitstream, no error, no warning; the request routed into the PS7\'s IRQF2P[0]', { timeout: 600000 }, async () => {
  const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, `${name}: ${r.content[0].text}`); return r; };
  await ok('new_project', { name: 'pl_irq', board: 'zybo-z7' });
  const t = zynqPlTop({ module: { name: 'ticker', ports: PORTS }, map: MAP, lang: 'vhdl', fixedIo: false }), s = generateRegmap(MAP, { lang: 'vhdl' });
  for (const [p, x] of [[`zybo_z7/${s.file}`, s.code], ['zybo_z7/ticker.vhd', TICKER], [`zybo_z7/${t.file}`, t.code]]) await ok('write_file', { project: 'pl_irq', path: p, text: x });
  await ok('set_top', { project: 'pl_irq', top: 'ticker_zynq', update_constraints: true });
  const r = await ok('run_process', { project: 'pl_irq', process: 'bitstream', toolchain: 'silinx' });
  assert.deepEqual([r.structuredContent.errors, r.structuredContent.warnings], [[], []]);
  const dir = P.projectDir('pl_irq'), fasm = fs.readFileSync(path.join(dir, 'build/open/routed.fasm'), 'utf8');
  assert.match(fasm, /^PSS2_X32Y105\.PS7_IRQF2P0\.PSS_IMUX_\S+/m, 'IRQF2P[0] routed');
  // (its net the flip-flop's of the request, count's bit 3, the LED's too; IRQF2P[1] to [19] one other, the constant 0)
  const m = Object.values(JSON.parse(fs.readFileSync(path.join(dir, 'build/open/routed.json'), 'utf8')).modules).find((x) => Object.values(x.cells ?? {}).some((c) => /^PS7/.test(c.type)));
  const ps7 = Object.values(m.cells).find((c) => /^PS7/.test(c.type)), pin = (k) => ps7.connections[`IRQF2P${k}`][0];
  const driver = Object.values(m.cells).find((c) => Object.entries(c.connections).some(([q, b]) => c.port_directions[q] === 'output' && b[0] === pin(0)));
  assert.equal(driver.type, 'SLICE_FFX');
  assert.equal(new Set(Array.from({ length: 19 }, (_, k) => pin(k + 1))).size, 1);
  assert.notEqual(pin(0), pin(1));
  assert.ok(fs.existsSync(path.join(dir, 'build/ticker_zynq.bit')), 'its bitstream');
});
