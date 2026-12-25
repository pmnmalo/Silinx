// The names of a schematic's instances in Check Schematic (#10791): one the HDL cannot have said, an error where the HDL
// writes it (a module's instance, a primitive's, a block's) and a warning where it is only in the comments (a gate's); a
// name that a copy of an array has too; the escaped name of a Verilog source, whole in VHDL. The HDL of the names
// accepted compiled and simulated in VHDL and in Verilog, no warnings; the messages in Portuguese; the MCP's check_drawing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generateHdl, normalizeDoc, symbolPins } from '../core/schdoc.js';
import { arrayOf } from '../core/sch-array.js';
import { simulate } from '../core/compile.js';
import { scratchEnv } from './server-helpers.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t } = await import('../web/js/i18n.js');

const M = { name: 'm', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] };
const mods = { m: M };
const SRC = {
  vhdl: 'library ieee; use ieee.std_logic_1164.all;\nentity m is port (a : in std_logic; y : out std_logic); end m;\narchitecture r of m is begin y <= not a; end r;\n',
  verilog: 'module m(input a, output y);\n  assign y = ~a;\nendmodule\n',
};
// a sheet of the instances `names` of m (an array's on buses), each pin wired to a marker of its own: a0, y0, a1, y1…
function sheet(names, lang, type = 'module') {
  const doc = { version: 4, name: 'top', lang, symbols: [], wires: [], ports: [], labels: [] };
  names.forEach((name, i) => {
    const s = { id: `S${i}`, type, x: 300, y: 100 + 200 * i, rot: 0, mirror: false, name, params: type === 'module' ? { module: 'm', generics: {}, ports: M.ports.map((p) => ({ ...p })) } : { width: 1 } };
    doc.symbols.push(s);
    for (const p of symbolPins(s, mods)) {
      const out = p.dir === 'out', x = p.x + (out ? 60 : -60);
      doc.wires.push({ id: `w${i}${p.name}`, points: [{ x: p.x, y: p.y }, { x, y: p.y }] });
      doc.ports.push({ id: `p${i}${p.name}`, name: `${out ? 'y' : 'a'}${i}`, dir: p.dir, width: arrayOf(s)?.n ?? 1, x, y: p.y });
    }
  });
  return normalizeDoc(doc, { modules: mods });
}
const check = (names, lang, type) => generateHdl(sheet(names, lang, type), { lang, modules: mods }).diagnostics.map((d) => [d.severity, d.message, d.ref.id]);

test('#10791 an instance name the HDL cannot have: an error, in the language of the HDL; a gate\'s a warning', () => {
  for (const [lang, L] of [['vhdl', 'VHDL'], ['verilog', 'VERILOG']]) {
    for (const n of ['my inst!', '1u', 'r(0:0)', 'r(3:0']) assert.deepEqual(check([n], lang), [['error', `instance name '${n}' is not a valid ${L} identifier`, 'S0']], `${lang}: ${n}`);
    assert.deepEqual(check(['my gate!'], lang, 'inv'), [['warning', `instance name 'my gate!' is not a valid ${L} identifier`, 'S0']], `${lang}: a gate`);
    assert.deepEqual(check(['my_inst', 'r(1:0)', 'inst_3'], lang), [], `${lang}: good names`);
  }
  // (Verilog's own names: valid there, not in VHDL; an array's copies the names of the HDL, a__b_1)
  for (const n of ['_u', 'u_', 'a__b', 'a$b']) {
    assert.deepEqual(check([n], 'verilog'), [], `verilog: ${n}`);
    assert.deepEqual(check([n], 'vhdl'), [['error', `instance name '${n}' is not a valid VHDL identifier`, 'S0']], `vhdl: ${n}`);
  }
  assert.deepEqual(check(['a_(1:0)'], 'vhdl'), [['error', "instance name 'a_(1:0)' is not a valid VHDL identifier", 'S0']]);
  // (a reserved word: its own message only)
  assert.deepEqual(check(['signal'], 'vhdl'), [['error', "'signal' is a reserved word of VHDL: rename it", 'S0']]);
});

test('#10791 a name that a copy of an array has too: said once an instance', () => {
  const dup = (n, arr, id = 'S1') => ['error', `duplicate instance name '${n}': a copy of ${arr} has it`, id];
  for (const lang of ['vhdl', 'verilog']) {
    assert.deepEqual(check(['r(1:0)', 'r_1'], lang), [dup('r_1', 'r(1:0)')], lang);
    assert.deepEqual(check(['r_1', 'r(1:0)'], lang), [dup('r_1', 'r(1:0)')], `${lang}: the array last`);
    assert.deepEqual(check(['r(3:0)', 'r(5:2)'], lang), [dup('r_3', 'r(3:0)')], `${lang}: two arrays, two copies repeated`);
    assert.deepEqual(check(['r(1:0)', 'r(1:0)'], lang), [['error', "duplicate instance name 'r(1:0)'", 'S1']], lang);
    assert.deepEqual(check(['r', 'r'], lang), [['error', "duplicate instance name 'r'", 'S1']], lang);
    assert.deepEqual(check(['r(1:0)', 'r', 'r_2', 'r(4:3)'], lang), [], `${lang}: none repeated`);
  }
  assert.deepEqual(check(['r(1:0)', 'R_1'], 'vhdl'), [dup('R_1', 'r(1:0)')], 'VHDL: whatever the letter case');
  assert.deepEqual(check(['r(1:0)', 'R_1'], 'verilog'), []);
});

test('#10791 the names accepted: compiled, elaborated and simulated in VHDL and in Verilog; an escaped name whole', () => {
  const names = ['r(1:0)', 'r_2', '\\a.b'];
  const TB = {
    vhdl: `library ieee; use ieee.std_logic_1164.all;
entity tb is end tb;
architecture s of tb is signal a0, y0 : std_logic_vector(1 downto 0); signal a1, y1, a2, y2 : std_logic; begin
  uut : entity work.top port map (a0 => a0, y0 => y0, a1 => a1, y1 => y1, a2 => a2, y2 => y2);
  process begin
    a0 <= "01"; a1 <= '0'; a2 <= '1'; wait for 10 ns;
    assert y0 = "10" and y1 = '1' and y2 = '0' report "wrong" severity error;
    report "done"; wait;
  end process;
end s;
`,
    verilog: `module tb; reg [1:0] a0; wire [1:0] y0; reg a1, a2; wire y1, y2;
  top uut (.a0(a0), .y0(y0), .a1(a1), .y1(y1), .a2(a2), .y2(y2));
  initial begin a0 = 2'b01; a1 = 0; a2 = 1; #10; if (y0 !== 2'b10 || y1 !== 1 || y2 !== 0) $display("wrong"); $display("done"); end
endmodule
`,
  };
  for (const lang of ['vhdl', 'verilog']) {
    const g = generateHdl(sheet(names, lang), { lang, modules: mods }), x = lang === 'vhdl' ? 'vhd' : 'v';
    assert.deepEqual(g.diagnostics, [], lang);
    assert.ok(g.code.includes(lang === 'vhdl' ? '\\a.b\\ : entity work.m' : 'm \\a.b ('), g.code);
    const r = simulate([{ path: `m.${x}`, text: SRC[lang] }, { path: `top.${x}`, text: g.code }, { path: `tb.${x}`, text: TB[lang] }], 'tb', { until: 1e6 });
    assert.deepEqual([...r.errors, ...r.lib.errors, ...r.design.diags].map((e) => e.message), [], `${lang}: no errors nor warnings`);
    assert.deepEqual(r.sim.log.map((l) => /wrong|done/.exec(l.text)?.[0]), ['done'], lang);
  }
});

test('#10791 the messages in Portuguese', () => {
  assert.equal(t("instance name 'my inst!' is not a valid VHDL identifier"), "o nome de instância 'my inst!' não é um identificador VHDL válido");
  assert.equal(t("instance name '1u' is not a valid VERILOG identifier"), "o nome de instância '1u' não é um identificador VERILOG válido");
  assert.equal(t("duplicate instance name 'r_1': a copy of r(1:0) has it"), "nome de instância duplicado 'r_1': uma cópia de r(1:0) já o tem");
  assert.equal(t("duplicate instance name 'U1'"), "nome de instância duplicado 'U1'");
});

let tmp;
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
test('#10791 the MCP\'s check_drawing says the same; the schematic saved still opens', async () => {
  tmp = await scratchEnv('silinx-mcp-instnames-');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
  await call('new_project', { name: 'names' });
  await call('write_file', { project: 'names', path: 'src/m.vhd', text: SRC.vhdl });
  const doc = sheet(['my inst!', 'r(1:0)', 'r_1'], 'vhdl');
  await call('write_file', { project: 'names', path: 'src/top.sch.json', text: JSON.stringify(doc) });
  const { text } = (await call('check_drawing', { project: 'names', file: 'src/top.sch.json' })).content[0];
  for (const m of ["duplicate instance name 'r_1': a copy of r(1:0) has it", "instance name 'my inst!' is not a valid VHDL identifier"]) assert.ok(text.includes(m), text);
  const back = JSON.parse((await call('read_file', { project: 'names', path: 'src/top.sch.json' })).content[0].text);
  assert.deepEqual(back.symbols.map((s) => s.name), ['my inst!', 'r(1:0)', 'r_1']);
});
