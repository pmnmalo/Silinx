// The MCP's simulate with its coverage (#8661, #2674: server/mcp-hdl.js, core/coverage.js): a state machine's test bench
// counted by hand (test/coverage.test.js's), its summary line and its warnings in the text and in the messages, the
// data's totals and what each unit left uncovered (summary), every item (full), none by default (off); the options'
// errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

// (here, not in a before: two of a file's top level start together, and the next one's calls need the workspace, #10624)
const tmp = await scratchEnv('silinx-mcp-coverage-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const F_VHD = `library ieee; use ieee.std_logic_1164.all;
entity f is port (clk, go : in std_logic; busy : out std_logic); end f;
architecture rtl of f is
  type st_t is (IDLE, RUN, DONE, ERR);
  signal st : st_t := IDLE;
begin
  process (clk) begin
    if rising_edge(clk) then
      case st is
        when IDLE => if go = '1' then st <= RUN; end if;
        when RUN => st <= DONE;
        when DONE => if go = '0' then st <= IDLE; else st <= DONE; end if;
        when ERR => st <= IDLE;
      end case;
    end if;
  end process;
  busy <= '1' when st = RUN else '0';
end rtl;
`;
const F_TB = `library ieee; use ieee.std_logic_1164.all;
entity tb is end tb;
architecture t of tb is
  signal clk : std_logic := '0'; signal go : std_logic := '1'; signal busy : std_logic;
begin
  u: entity work.f port map (clk, go, busy);
  clk <= not clk after 5 ns;
  go <= '0' after 22 ns;
  mon: process (busy) begin
    if busy = '1' then null; -- @cover busy_high
    elsif busy = 'Z' then null; -- @cover busy_floating
    end if;
  end process;
end t;
`;
const SUMMARY = 'Coverage of tb: statements 8/10 (80%), branches 8/10 (80%), toggles 5/6 (83%), states 3/4 (75%), transitions 3/4 (75%), cover points 1/2 (50%)';

const P = await import('../server/projects.js');
let D;
const fails = async (args, text) => { const r = await call('simulate', args); assert.equal(r.isError, true); assert.equal(r.text, `simulate: ${text}`); };
before(async () => {
  await ok('new_project', { name: 'c' });
  D = (await P.readProject('c')).constraints.split('/')[0];
  await ok('write_file', { project: 'c', path: `${D}/src/f.vhd`, text: F_VHD });
  await ok('write_file', { project: 'c', path: `${D}/sim/tb.vhd`, text: F_TB });
  await ok('set_top', { project: 'c', sim_top: 'tb' });
});
const WARNINGS = () => [`cover point busy_floating (${D}/sim/tb.vhd line 11) was never reached in tb`, 'state err of st in tb.u never reached'];

test('simulate, coverage summary: its summary line and its warnings (text and messages), the totals, what each unit left uncovered', async () => {
  const r = await ok('simulate', { project: 'c', time_ns: 40, coverage: 'summary' });
  const lines = r.text.split('\n');
  const at = lines.indexOf(SUMMARY);
  assert.ok(at > 0, r.text);
  assert.deepEqual(lines.slice(at, at + 3), [SUMMARY, ...WARNINGS().map(w => `WARNING: ${w}`)]);
  assert.deepEqual(r.data.messages.slice(-3).map(m => [m.severity, m.text]), [['info', SUMMARY], ...WARNINGS().map(w => ['warning', `WARNING: ${w}`])]);
  const c = r.data.coverage;
  assert.equal(c.summary, SUMMARY);
  assert.deepEqual(c.warnings, WARNINGS());
  assert.deepEqual(c.totals, { statements: { hit: 8, total: 10 }, branches: { hit: 8, total: 10 }, toggles: { hit: 5, total: 6 }, states: { hit: 3, total: 4 }, transitions: { hit: 3, total: 4 }, points: { hit: 1, total: 2 }, bins: { hit: 0, total: 0 } });
  assert.deepEqual(c.units.map(u => [u.path, u.module, !!u.bench]), [['tb', 'tb', true], ['tb.u', 'f', false]]);
  // the design's: DONE's else assignment (line 12, its second statement) and ERR's (13) never run; go never rises
  assert.deepEqual(c.units[1].uncovered, {
    lines: [`${D}/src/f.vhd:12`, `${D}/src/f.vhd:13`], branches: [`${D}/src/f.vhd:13 when`, `${D}/src/f.vhd:12 else`], toggles: ['go rise'],
    states: ['st=err'], transitions: ['st: err > idle'], points: [],
  });
  assert.deepEqual(c.units[0].uncovered.points, ['busy_floating']);
});

test('simulate, coverage full: every item; off (the default): none', async () => {
  const full = (await ok('simulate', { project: 'c', time_ns: 40, coverage: 'full' })).data.coverage;
  const u = full.units.find(x => x.path === 'tb.u');
  assert.deepEqual(u.fsms[0].states.items.map(s => [s.name, s.count]), [['idle', 2], ['run', 1], ['done', 1], ['err', 0]]);
  assert.deepEqual(u.toggles.ports.map(p => [p.name, p.rise, p.fall]), [['clk', [4], [4]], ['go', [0], [1]], ['busy', [1], [1]]]);
  assert.deepEqual(full.units.find(x => x.path === 'tb').points.map(p => [p.name, p.line, p.count]), [['busy_high', 10, 1], ['busy_floating', 11, 0]]);
  const off = await ok('simulate', { project: 'c', time_ns: 40 });
  assert.equal(off.data.coverage, undefined);
  assert.ok(!off.text.includes('Coverage of'));
});

test('simulate, coverage: its errors', async () => {
  await fails({ project: 'c', coverage: 'all' }, 'coverage: one of off, summary, full');
  await fails({ project: 'c', coverage: 'full', model: 'postsynth' }, 'coverage: of the behavioural model only (model: behavioral)');
});

// a SystemVerilog covergroup's bins (#8829): its line in the summary, its warning, its data (summary and full)
const CG_TB = `module tb;
  logic [1:0] k;
  covergroup cg with function sample(logic [1:0] v);
    cv: coverpoint v { bins lo = {[0:1]}; bins two = {2}; bins three = {3}; }
  endgroup
  cg g = new;
  initial begin
    g.sample(0); g.sample(2); g.sample(2);
    $display("%0.2f", g.get_coverage());
  end
endmodule
`;
test('#8829 simulate, coverage: a covergroup\'s bins in the summary, its warning, its data', async () => {
  await ok('new_project', { name: 'cg' });
  await ok('write_file', { project: 'cg', path: 'sim/tb.sv', text: CG_TB });
  await ok('set_top', { project: 'cg', sim_top: 'tb' });
  const r = await ok('simulate', { project: 'cg', time_ns: 10, coverage: 'summary' });
  const c = r.data.coverage;
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 66.67']);
  assert.match(c.summary, /, covergroup bins 2\/3 \(66%\)$/);
  assert.deepEqual(c.totals.bins, { hit: 2, total: 3 });
  assert.deepEqual(c.warnings, ['covergroup cg in tb: bin cv.three never hit']);
  assert.ok(r.text.includes('WARNING: covergroup cg in tb: bin cv.three never hit'));
  assert.deepEqual(c.covergroups, [{ name: 'cg', scope: 'tb', coverage: 66.67, points: [{ name: 'cv', coverage: 66.67, hit: 2, total: 3, uncovered: ['three'] }] }]);
  const full = (await ok('simulate', { project: 'cg', time_ns: 10, coverage: 'full' })).data.coverage.covergroups[0];
  assert.deepEqual(full.points[0].bins, [{ name: 'lo', count: 1 }, { name: 'two', count: 2 }, { name: 'three', count: 0 }]);
  assert.deepEqual(full.instances, [66.67]);
});

// a covergroup's arguments (#8829 part 3b): each object's bins its own, merged by name in the report
test('#8829 simulate, coverage: a covergroup with arguments, its objects\' bins merged by name', async () => {
  await ok('new_project', { name: 'ca' });
  await ok('write_file', { project: 'ca', path: 'sim/tb.sv', text: 'module tb;\n  covergroup cg(int top) with function sample(bit [2:0] v);\n    cv: coverpoint v { bins lo[] = {[0:top]}; }\n  endgroup\n  cg a = new(1), b = new(2);\n  initial begin a.sample(0); b.sample(2); end\nendmodule\n' });
  await ok('set_top', { project: 'ca', sim_top: 'tb' });
  const c = (await ok('simulate', { project: 'ca', time_ns: 10, coverage: 'full' })).data.coverage;
  // (a: lo[0], lo[1], 1 of 2; b: lo[0..2], 1 of 3: their mean, 41.67; the bins of both by name: 2 of 3 hit)
  assert.deepEqual(c.covergroups.map(g => [g.coverage, g.points[0].bins, g.instances]),
    [[41.67, [{ name: 'lo[0]', count: 1 }, { name: 'lo[1]', count: 0 }, { name: 'lo[2]', count: 1 }], [50, 33.33]]]);
  assert.deepEqual(c.warnings, ['covergroup cg in tb: bin cv.lo[1] never hit']);
});

// a cross (#8829 part 2): its bins, the coverpoints it crosses
test('#8829 simulate, coverage: a cross\'s bins and the coverpoints it crosses', async () => {
  await ok('new_project', { name: 'cx' });
  await ok('write_file', { project: 'cx', path: 'sim/tb.sv', text: 'module tb;\n  covergroup cg with function sample(bit a, bit b);\n    ca: coverpoint a;\n    cb: coverpoint b;\n    ab: cross ca, cb;\n  endgroup\n  cg g = new;\n  initial begin g.sample(0, 0); g.sample(1, 1); end\nendmodule\n' });
  await ok('set_top', { project: 'cx', sim_top: 'tb' });
  const c = (await ok('simulate', { project: 'cx', time_ns: 10, coverage: 'summary' })).data.coverage;
  assert.deepEqual(c.covergroups[0].points.map(p => [p.name, p.cross ?? null, p.hit, p.total, p.uncovered]), [
    ['ca', null, 2, 2, []], ['cb', null, 2, 2, []], ['ab', ['ca', 'cb'], 2, 4, ['<auto[0],auto[1]>', '<auto[1],auto[0]>']]]);
  assert.deepEqual(c.warnings, ['covergroup cg in tb: bins ab.<auto[0],auto[1]>, ab.<auto[1],auto[0]> never hit']);
});
