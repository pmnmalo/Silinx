// The simulator's wave configuration file (#1019, core/wcfg.js): written and read back the same (the signals, their
// order and radix, the dividers, the groups, the markers), the text as ISim's .wcfg, a file written by ISim read, and
// what is not a wave configuration refused; the file's path in the project (wcfgPath, wcfgList); a configuration's rows
// from and onto a design's signals (wcfgSignal, placeWcfg: the wave window's and the MCP's, #2839), on an elaborated
// VHDL and Verilog design.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeWcfg, readWcfg, wcfgPath, wcfgList, wcfgSignal, wcfgSigPath, placeWcfg, ownWcfgPath } from '../core/wcfg.js';
import { compile, elaborate } from '../core/compile.js';

const CFG = {
  tops: ['tb_top'],
  rows: [
    { kind: 'sig', path: '/tb_top/clk', name: 'clk', type: 'logic', radix: 'default', expanded: false },
    { kind: 'div', name: 'Counter' },
    { kind: 'sig', path: '/tb_top/uut/cnt', name: 'cnt', type: 'array', radix: 'hex', expanded: true },
    { kind: 'group', name: 'Outputs', expanded: false, rows: [
      { kind: 'sig', path: '/tb_top/led', name: 'led', type: 'array', radix: 'bin', expanded: false },
      { kind: 'div', name: '' },
    ] },
    { kind: 'sig', path: '/tb_top/uut/state', name: 'state', type: 'other', radix: 'default', expanded: false },
  ],
  markers: [100000, 2500000],
};

test('#1019 wcfg: written and read back the same', () => {
  assert.deepEqual(readWcfg(writeWcfg(CFG)), CFG);
  // every radix
  for (const radix of ['default', 'bin', 'hex', 'oct', 'udec', 'sdec', 'c1dec', 'ascii']) {
    const c = { tops: ['t'], rows: [{ kind: 'sig', path: '/t/x', name: 'x', type: 'array', radix, expanded: false }], markers: [] };
    assert.deepEqual(readWcfg(writeWcfg(c)), c, radix);
  }
  // nothing shown, no top
  assert.deepEqual(readWcfg(writeWcfg({})), { tops: [], rows: [], markers: [] });
  // names with XML's special characters
  const odd = { tops: ['a&b'], rows: [{ kind: 'div', name: '<x> & "y" \'z\'' }, { kind: 'group', name: 'a<b', expanded: true, rows: [] }], markers: [0] };
  assert.deepEqual(readWcfg(writeWcfg(odd)), odd);
  assert.match(writeWcfg(odd), /<obj_property name="label">&lt;x&gt; &amp; &quot;y&quot; &apos;z&apos;<\/obj_property>/);
});

test('#11361, #11557 wcfg: one\'s complement, no radix of ISim\'s, in a property of Silinx\'s own; a file without it as before', () => {
  const OWN = '<obj_property name="SilinxRadix">c1dec</obj_property>', WAS = '<!-- Silinx radix: c1dec -->', HEX = '<obj_property name="Radix">HEXRADIX</obj_property>';
  const radixOf = (inside, around = '') => readWcfg(`<wave_config>${around}<wvobject type="array" fp_name="/t/x"><obj_property name="ElementShortName">x</obj_property>${inside}</wvobject>${around}</wave_config>`).rows[0].radix;
  const one = (radix) => writeWcfg({ tops: ['t'], rows: [{ kind: 'sig', path: '/t/x', name: 'x', type: 'array', radix }] });
  const text = one('c1dec');
  assert.match(text, /<obj_property name="ObjectShortName">x<\/obj_property>\n {6}<obj_property name="SilinxRadix">c1dec<\/obj_property>\n {3}<\/wvobject>/);
  // but for it, the file of the wave in the default radix
  assert.equal(text.replace(`      ${OWN}\n`, ''), one('default'));
  // the radixes ISim has, and one that is none: no such property; no comment in any
  for (const radix of ['default', 'bin', 'hex', 'oct', 'udec', 'sdec', 'ascii', 'constructor']) assert.doesNotMatch(one(radix), /SilinxRadix/, radix);
  assert.doesNotMatch(text, /<!--/);
  // a file without it reads as before; ISim's Radix, set there since, over it, whichever is first
  assert.deepEqual([radixOf(''), radixOf(HEX), radixOf('<obj_property name="Radix">NORADIX</obj_property>')], ['default', 'hex', 'default']);
  assert.deepEqual([radixOf(OWN), radixOf(HEX + OWN), radixOf(OWN + HEX)], ['c1dec', 'hex', 'hex']);
  // another value of it: ignored
  for (const v of ['', 'hex', 'C1DEC', 'constructor', 'c1dec2']) assert.equal(radixOf(`<obj_property name="SilinxRadix">${v}</obj_property>`), 'default', v);
  // the comment that said it before (#11361): read still, under a Radix, only in that exact form and just inside the wave
  assert.deepEqual([radixOf(WAS), radixOf(HEX + WAS), radixOf(WAS + HEX)], ['c1dec', 'hex', 'hex']);
  for (const c of ['<!--Silinx radix: c1dec-->', '<!-- silinx radix: c1dec -->', '<!-- Silinx radix: c1dec  -->', '<!-- Silinx radix: hex -->', '<!-- Silinx radix: constructor -->', '<!-- c1dec -->',
    `<![CDATA[${WAS}]]>`, `<obj_property name="label">${WAS}</obj_property>`]) assert.equal(radixOf(c), 'default', c);
  assert.equal(radixOf('', WAS), 'default');
  // each wave its own; a group's is not its waves'
  for (const own of [OWN, WAS]) {
    const g = readWcfg(`<wave_config><wvobject type="group" fp_name="group1">${own}<wvobject type="array" fp_name="/t/x"/><wvobject type="array" fp_name="/t/y">${own}</wvobject></wvobject></wave_config>`);
    assert.deepEqual(g.rows[0].rows.map((r) => r.radix), ['default', 'c1dec']);
  }
});

test('#11557 wcfg: a file ISim 14.7 saved keeps the one\'s complement radix', () => {
  // (the waves as ISim's `wcfg save` wrote them, after its `wcfg open` of a file of Silinx's)
  const saved = `<?xml version="1.0" encoding="UTF-8"?>
<wave_config>
   <WVObjectSize size="2" />
   <wvobject fp_name="/tb/a" type="array" db_ref_id="1">
      <obj_property name="ElementShortName">a[7:0]</obj_property>
      <obj_property name="ObjectShortName">a[7:0]</obj_property>
      <obj_property name="SilinxRadix">c1dec</obj_property>
   </wvobject>
   <wvobject fp_name="/tb/b" type="array" db_ref_id="1">
      <obj_property name="ElementShortName">b[7:0]</obj_property>
      <obj_property name="ObjectShortName">b[7:0]</obj_property>
      <obj_property name="Radix">HEXRADIX</obj_property>
   </wvobject>
</wave_config>
`;
  assert.deepEqual(readWcfg(saved).rows.map((r) => [r.path, r.radix]), [['/tb/a', 'c1dec'], ['/tb/b', 'hex']]);
});

test('#1019 wcfg: the text is ISim\'s .wcfg', () => {
  const text = writeWcfg(CFG);
  assert.equal(text.split('\n')[0], '<?xml version="1.0" encoding="UTF-8"?>');
  assert.match(text, /<top_module name="tb_top" \/>/);
  assert.match(text, /<WVObjectSize size="5" \/>/);
  assert.match(text, /<wvobject fp_name="\/tb_top\/uut\/cnt" type="array">\n {6}<obj_property name="ElementShortName">cnt<\/obj_property>\n {6}<obj_property name="ObjectShortName">cnt<\/obj_property>\n {6}<obj_property name="Radix">HEXRADIX<\/obj_property>/);
  assert.match(text, /<wvobject fp_name="divider2" type="divider">\n {6}<obj_property name="label">Counter<\/obj_property>\n {6}<obj_property name="DisplayName">label<\/obj_property>\n {3}<\/wvobject>/);
  // a group's members inside it
  assert.match(text, /<wvobject fp_name="group4" type="group">[\s\S]*?<wvobject fp_name="\/tb_top\/led" type="array">[\s\S]*?<\/wvobject>[\s\S]*?<\/wvobject>\n {3}<\/wvobject>/);
  assert.match(text, /<wave_markers>\n {6}<marker time="100000000fs" label="" \/>\n {6}<marker time="2500000000fs" label="" \/>\n {3}<\/wave_markers>\n<\/wave_config>\n$/);
  // the default radix is not written; no markers, no <wave_markers>
  assert.doesNotMatch(writeWcfg({ rows: [{ kind: 'sig', path: '/t/x', radix: 'default' }] }), /Radix|wave_markers/);
});

test('#1019 wcfg: a file written by ISim (its other elements and properties ignored)', () => {
  const isim = `<?xml version="1.0" encoding="UTF-8"?>
<wave_config>
   <wave_state>
   </wave_state>
   <db_ref_list>
      <db_ref path="./isim.wdb" id="1" type="auto">
         <top_modules>
            <top_module name="numeric_std" />
            <top_module name="tb_top" />
         </top_modules>
      </db_ref>
   </db_ref_list>
   <zoom_setting>
      <ZoomStartTime time="0fs"></ZoomStartTime>
      <ZoomEndTime time="2000001fs"></ZoomEndTime>
      <Cursor1Time time="1000000fs"></Cursor1Time>
   </zoom_setting>
   <column_width_setting>
      <NameColumnWidth column_width="146"></NameColumnWidth>
      <ValueColumnWidth column_width="91"></ValueColumnWidth>
   </column_width_setting>
   <WVObjectSize size="3" />
   <wvobject type="logic" fp_name="/tb_top/clk">
      <obj_property name="ElementShortName">clk</obj_property>
      <obj_property name="ObjectShortName">clk</obj_property>
   </wvobject>
   <wvobject type="array" fp_name="/tb_top/sw">
      <obj_property name="ElementShortName">sw[7:0]</obj_property>
      <obj_property name="ObjectShortName">sw[7:0]</obj_property>
      <obj_property name="Radix">UNSIGNEDDECRADIX</obj_property>
   </wvobject>
   <!-- a comment -->
   <wvobject type="divider" fp_name="divider21">
      <obj_property name="label">My &amp; divider</obj_property>
      <obj_property name="DisplayName">label</obj_property>
   </wvobject>
   <marker time="500000000" label="" />
</wave_config>
`;
  assert.deepEqual(readWcfg(isim), {
    tops: ['numeric_std', 'tb_top'],
    rows: [
      { kind: 'sig', path: '/tb_top/clk', name: 'clk', type: 'logic', radix: 'default', expanded: false },
      { kind: 'sig', path: '/tb_top/sw', name: 'sw[7:0]', type: 'array', radix: 'udec', expanded: false },
      { kind: 'div', name: 'My & divider' },
    ],
    markers: [500000],
  });
});

// a file with a marker at 15 ns: its `<wave_markers>` and its signals as each program writes them
const SIGNAL = (ref = '') => `   <wvobject fp_name="/tb/a" type="array"${ref}>
      <obj_property name="ElementShortName">a[7:0]</obj_property>
      <obj_property name="ObjectShortName">a[7:0]</obj_property>
   </wvobject>
`;
const MARKERS = (...times) => `   <wave_markers>
${times.map((t) => `      <marker time="${t}" label="" />\n`).join('')}   </wave_markers>
`;
const FILE = (...parts) => `<?xml version="1.0" encoding="UTF-8"?>
<wave_config>
   <wave_state>
   </wave_state>
   <db_ref_list>
      <db_ref path="./isim.wdb" id="1" type="auto">
         <top_modules>
            <top_module name="tb" />
         </top_modules>
      </db_ref>
   </db_ref_list>
   <WVObjectSize size="1" />
${parts.join('')}</wave_config>
`;
const ISIM_SIGNAL = SIGNAL(' db_ref_id="1"');

test('#11681 wcfg: the markers are written in femtoseconds, as ISim has them, with their unit', () => {
  const text = writeWcfg({ tops: ['tb'], rows: [{ kind: 'sig', path: '/tb/a', name: 'a[7:0]', type: 'array' }], markers: [0, 15000, 30000.4] });
  assert.equal(text, FILE(SIGNAL(), MARKERS('0fs', '15000000fs', '30000000fs')));
  assert.deepEqual(readWcfg(text).markers, [0, 15000, 30000]);
  // past 2^53 fs (9 s): every digit
  const late = writeWcfg({ markers: [9007199254741] });
  assert.match(late, /<marker time="9007199254741000fs"/);
  assert.deepEqual(readWcfg(late).markers, [9007199254741]);
});

test('#11681 wcfg: a file of ISim\'s has its markers in femtoseconds, one Silinx wrote with no unit in picoseconds', () => {
  const at = (...parts) => readWcfg(FILE(...parts)).markers;
  // ISim's own: the markers before the signals, which have their database's number
  assert.deepEqual(at(MARKERS(20000000), ISIM_SIGNAL), [20000]);
  // Silinx's, to 16.1.0: the markers last
  assert.deepEqual(at(SIGNAL(), MARKERS(15000, 400500)), [15000, 400500]);
  assert.deepEqual(at(SIGNAL().replace('   </wvobject>', '      <!-- Silinx radix: c1dec -->\n   </wvobject>'), MARKERS(15000)), [15000]);
  // that file saved again by ISim, which had shown its marker at 15 ps, with one of ISim's own at 30 ns
  assert.deepEqual(at(MARKERS(15000, 30000000), ISIM_SIGNAL), [15, 30000]);
  // a new one saved again by ISim, which drops the unit
  assert.deepEqual(at(MARKERS(15000000), ISIM_SIGNAL), [15000]);
  // dividers alone (no database's number on them): still by where the markers are
  const divider = '   <wvobject fp_name="divider1" type="divider">\n      <obj_property name="label">D</obj_property>\n   </wvobject>\n';
  assert.deepEqual([at(MARKERS(15000000), divider), at(divider, MARKERS(15000))], [[15000], [15000]]);
  // the markers last, but with what Silinx never wrote (a group's signal with its database's number, a zoom): not Silinx's
  assert.deepEqual(at(`   <wvobject fp_name="group1" type="group">\n${ISIM_SIGNAL}   </wvobject>\n`, MARKERS(15000000)), [15000]);
  assert.deepEqual(at('   <zoom_setting>\n   </zoom_setting>\n', SIGNAL(), MARKERS(15000000)), [15000]);
  // no signal at all: both programs write the same text, read as Silinx's, as before
  assert.deepEqual(at(MARKERS(15000)), [15000]);
});

test('#9136 ownWcfgPath: a simulated module\'s own wave configuration, next to its file', () => {
  assert.equal(ownWcfgPath('sim/tb_gates.vhd', 'tb_gates'), 'sim/tb_gates.wcfg');
  assert.equal(ownWcfgPath('basys2/src/prescaler.v', 'prescaler'), 'basys2/src/prescaler.wcfg');
  assert.equal(ownWcfgPath('top.vhd', 'top'), 'top.wcfg');                  // (at the project's root)
  assert.equal(ownWcfgPath('a\\b\\tb.v', 'tb'), 'a/b/tb.wcfg');            // (a Windows path)
  assert.equal(ownWcfgPath(undefined, 'tb'), 'tb.wcfg');                    // (a module with no file known)
  assert.equal(ownWcfgPath('sim/tb.vhd', ''), null);                      // (no module: no file)
  assert.equal(ownWcfgPath('sim/tb.vhd', '..'), null);
});

test('#1019 wcfgPath: a name typed for the file, as a path of the project', () => {
  assert.equal(wcfgPath('sim/tb_top.wcfg'), 'sim/tb_top.wcfg');
  assert.equal(wcfgPath('  my_waves '), 'my_waves.wcfg');
  assert.equal(wcfgPath('waves.WCFG'), 'waves.WCFG');
  assert.equal(wcfgPath('./sim/a-b.1'), 'sim/a-b.1.wcfg');
  assert.equal(wcfgPath('/sim\\tb.wcfg'), 'sim/tb.wcfg');
  for (const bad of ['', '   ', null, undefined, '../x', 'sim/../../x', 'a b', 'sim//x', '.hidden', 'x/.wcfg', 'a?b'])
    assert.equal(wcfgPath(bad), null, String(bad));
});

test('#1019 wcfgList: the project\'s configurations, the module\'s own first', () => {
  const files = ['src/top.vhd', 'z.wcfg', 'sim/tb_top.wcfg', 'a.wcfg', 'sim/TB_TOP.wcfg.bak', 'other/tb_top.WCFG'];
  assert.deepEqual(wcfgList(files, 'tb_top'), ['other/tb_top.WCFG', 'sim/tb_top.wcfg', 'a.wcfg', 'z.wcfg']);
  assert.deepEqual(wcfgList(files, 'top'), ['a.wcfg', 'other/tb_top.WCFG', 'sim/tb_top.wcfg', 'z.wcfg']);
  assert.deepEqual(wcfgList([], 'top'), []);
});

test('#1019 wcfg: what is not a wave configuration is refused', () => {
  assert.throws(() => readWcfg(''), /not a wave configuration/);
  assert.throws(() => readWcfg('{"rows": []}'), /not a wave configuration/);
  assert.throws(() => readWcfg('<?xml version="1.0"?><project><wvobject/></project>'), /not a wave configuration/);
  assert.throws(() => readWcfg('<wave_config><wvobject type="logic" fp_name="/a"></wave_config>'), /malformed XML: <\/wave_config> closes <wvobject>/);
  assert.throws(() => readWcfg('<wave_config><wvobject type="logic" fp_name="/a">'), /malformed XML: <wvobject> not closed/);
  assert.throws(() => readWcfg('<wave_config>< wvobject></wave_config>'), /malformed XML near/);
  // a marker with no time, a negative one or one in another unit: left out
  assert.deepEqual(readWcfg('<wave_config><marker label="" /><marker time="-5" /><marker time="7ns" /><marker time="7000" /></wave_config>').markers, [7]);
});

// a design of its own, in each language: a clock, a bus, an integer, an instance's signal
const VHDL = `library ieee; use ieee.std_logic_1164.all;
entity sub is port (a : in std_logic; y : out std_logic); end sub;
architecture rtl of sub is signal inner : std_logic_vector(3 downto 0); begin y <= a; inner <= (others => a); end rtl;
entity tb is end tb;
architecture sim of tb is signal clk : std_logic := '0'; signal bus8 : std_logic_vector(7 downto 0); signal n : integer := 0; signal q : std_logic;
begin uut: entity work.sub port map (a => clk, y => q); end sim;`;
const VERILOG = `module sub(input a, output y); reg [3:0] inner; assign y = a; endmodule
module tb; reg clk = 0; reg [7:0] bus8; integer n; wire q; sub uut(.a(clk), .y(q)); endmodule`;
for (const [lang, text] of [['vhdl', VHDL], ['verilog', VERILOG]]) {
  test(`#2839 wcfg: a design's signals as rows and a configuration placed on them (${lang})`, () => {
    const design = elaborate(compile([{ path: `tb.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text }]), 'tb');
    const sig = (p) => design.signals.find((s) => wcfgSigPath(s) === p);
    assert.deepEqual(wcfgSignal(sig('/tb/clk')), { kind: 'sig', path: '/tb/clk', name: 'clk', radix: 'default', expanded: false, type: 'logic' });
    assert.deepEqual(wcfgSignal(sig('/tb/bus8'), { radix: 'hex', expanded: 1 }), { kind: 'sig', path: '/tb/bus8', name: 'bus8', radix: 'hex', expanded: true, type: 'array' });
    assert.equal(wcfgSignal(sig('/tb/n')).type, 'other');   // (an integer)
    // written, read back and placed: the same signals; a group in a group flattened; a signal the design has not, missing
    const rows = [wcfgSignal(sig('/tb/clk')), { kind: 'div', name: 'Sub' },
      { kind: 'group', name: 'G', expanded: false, rows: [wcfgSignal(sig('/tb/uut/inner'), { radix: 'bin' }), { kind: 'group', name: 'H', rows: [wcfgSignal(sig('/tb/bus8'))] }] },
      { kind: 'sig', path: '/tb/gone', name: 'gone' }];
    const { rows: placed, missing } = placeWcfg(readWcfg(writeWcfg({ tops: ['tb'], rows })).rows, design.signals);
    const show = (list) => list.map((r) => (r.kind === 'sig' ? [r.sig.path, r.radix, r.expanded] : r.kind === 'group' ? [r.name, r.expanded, show(r.rows)] : ['div', r.name]));
    assert.deepEqual(show(placed), [['tb.clk', 'default', false], ['div', 'Sub'], ['G', false, [['tb.uut.inner', 'bin', false], ['tb.bus8', 'default', false]]]]);
    assert.deepEqual(missing, ['/tb/gone']);
    assert.deepEqual(placeWcfg([], design.signals), { rows: [], missing: [] });
  });
}

// a VHDL block's signals have its label since #11325: a configuration saved before, without it
const BLOCKS = (body, decl = '') => elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity s is port (i : in std_logic); end; architecture x of s is signal k : std_logic; begin k <= i; end;
library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture a of tb is signal c : std_logic; ${decl} begin ${body} end;` }]), 'tb');
test('#11325 a block\'s signal by the name it had without the block\'s label: found when it is one signal\'s, else missing', () => {
  const at = (design, ...paths) => {
    assert.deepEqual(design.diags, []);
    const { rows, missing } = placeWcfg(paths.map((path) => ({ kind: 'sig', path, radix: 'hex' })), design.signals, design.blocks);
    return [rows.map((r) => [r.sig.path, r.radix]), missing];
  };
  const B = (l, body = '', name = 't') => `${l}: block signal ${name} : std_logic; begin ${name} <= c; ${body} end block;`;
  const one = BLOCKS(B('b1', `u: entity work.s port map (i => t); ${B('b2', '', 'w')}`));
  assert.deepEqual(at(one, '/tb/t', '/tb/b1/t', '/tb/w', '/tb/b1/b2/w', '/tb/u/k', '/tb/c'), [['b1.t', 'b1.t', 'b1.b2.w', 'b1.b2.w', 'b1.u.k', 'c'].map((n) => [`tb.${n}`, 'hex']), []]);
  // (never an instance's signal by its name alone, nor one with some of its labels)
  assert.deepEqual(at(one, '/tb/k', '/tb/b2/w', '/tb/b1/k', '/t'), [[], ['/tb/k', '/tb/b2/w', '/tb/b1/k', '/t']]);
  assert.deepEqual(at(BLOCKS(B('b1') + B('b2')), '/tb/t', '/tb/b2/t'), [[['tb.b2.t', 'hex']], ['/tb/t']]);
  assert.deepEqual(at(BLOCKS(B('b1'), 'signal t : std_logic;'), '/tb/t'), [[['tb.t', 'hex']], []]);
  // in a generate: its label and index stay
  assert.deepEqual(at(BLOCKS(`g: for i in 0 to 1 generate ${B('b1')} end generate;`), '/tb/g[1]/t', '/tb/t'), [[['tb.g[1].b1.t', 'hex']], ['/tb/t']]);
  // no block: as before
  assert.deepEqual(at(BLOCKS('g: if true generate signal t : std_logic; begin t <= c; end generate;'), '/tb/t'), [[], ['/tb/t']]);
});
