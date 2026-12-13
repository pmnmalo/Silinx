// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Identify (#8232): the small design that makes one of several connected FPGA boards of one kind give a visible sign, so
// the user can tell which physical board is which: candidate N's LEDs blink N in binary twice a second, and its
// seven-segment display, where it has one, shows "b N" (b in the leftmost digit, N in the rightmost ones). Made from the
// board's description (its clock, its LEDs, its display's segments and digit enables, their levels: as
// core/board-generics.js reads them), in Verilog (the one built: every family of the Silinx toolchain reads it) and in
// VHDL; its constraints by the board's pin table (core/board-constraints.js). Loaded in the FPGA's SRAM only: a board
// whose programmer writes its flash (the iCE40's) is refused, and so is one with neither LEDs nor a display.
//
//   const d = identifyDesign(resolveBoard('basys2'), 2);   // { top, lang, path, text, ports, sign } or { error }
//
// Isomorphic ES module, no DOM.
import { boardGenericValues } from './board-generics.js';
import { deviceFamily, constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { boardConstraintsFile } from './board-constraints.js';
import { familyProfile } from './family-profile.js';

const IDENTIFY_TOP = 'identify';
/** The highest candidate's number a design shows (two decimal digits). */
export const IDENTIFY_MAX = 99;

// a digit's segments, CA..CG lit (seg[0]=CA … seg[6]=CG, as every board's pin table orders them), and the b
const SEGS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
const B_SEGS = 'cdefg';
// a digit's seg[6:0] at its level (the boards' segments are active low: a lit segment is a 0)
const segBits = lit => [...'gfedcba'].map(s => (lit.includes(s) ? '0' : '1')).join('');
const BLANK = '1111111';

const ledOf = res => res.find(r => r.name === 'led') || res.find(r => r.group === 'LEDs') || null;

/** Why the board (resolveBoard's { board, device, resources }) gives no identifying sign, or null. */
export function identifyRefusal(resolved) {
  if (!resolved) return 'no board';
  if (familyProfile(deviceFamily(resolved.device)).program === 'spi-flash') return `the ${resolved.board.name} is programmed into its flash, not its FPGA alone: Identify would overwrite its design`;
  const res = resolved.resources || [];
  if (!boardGenericValues(resolved).CLK_HZ) return `the ${resolved.board.name} has no clock in its description`;
  if (!ledOf(res) && !res.some(r => r.name === 'seg')) return `the ${resolved.board.name} has neither LEDs nor a seven-segment display to signal with`;
  return null;
}

// the display's digits, an[0] the rightmost: "b N" (N's tens left of its units), as many as it has
function digitPatterns(digits, n) {
  const out = Array(digits).fill(BLANK);
  const num = String(n).split('').reverse();
  num.forEach((c, i) => { if (i < digits) out[i] = segBits(SEGS[+c]); });
  if (digits > num.length) out[digits - 1] = segBits(B_SEGS);
  return out;
}

/** What the candidate `n` shows on the board (its sign, the dialog's words): `LEDs blinking 10 (2 in binary), display "b 2"`. */
export function identifySign(resolved, n) {
  const res = resolved?.resources || [], led = ledOf(res), an = res.find(r => r.name === 'an');
  const bits = led ? (n % 2 ** led.pins.length).toString(2) : null;
  return [led && `LEDs blinking ${bits} (${n} in binary)`, res.some(r => r.name === 'seg') && an && `display "${an.pins.length > String(n).length ? 'b ' : ''}${n}"`].filter(Boolean).join(', ');
}

/**
 * The identifying design of candidate `n` (1 to IDENTIFY_MAX) on the board `resolved` (resolveBoard's): { top, lang, path,
 * text, ports (core/board-constraints.js ucfPort's shape), sign } in `lang` ('verilog', the one built, or 'vhdl'), or {
 * error } (identifyRefusal's, a number out of range). `clkHz`: another clock than the board's (a test's, to simulate it).
 */
export function identifyDesign(resolved, n, { lang = 'verilog', clkHz = null } = {}) {
  const why = identifyRefusal(resolved);
  if (why) return { error: why };
  if (!Number.isInteger(n) || n < 1 || n > IDENTIFY_MAX) return { error: `a candidate's number is 1 to ${IDENTIFY_MAX}, not ${n}` };
  const res = resolved.resources, g = boardGenericValues(resolved);
  const led = ledOf(res), seg = res.find(r => r.name === 'seg'), an = seg && res.find(r => r.name === 'an'), dp = seg && res.find(r => r.name === 'dp');
  const w = led?.pins.length || 0, d = an?.pins.length || 0;
  const ledLow = !!led?.extra?.activeLow, anLow = g.AN_LOW !== false;
  const bits = (n % 2 ** Math.max(w, 1)).toString(2).padStart(Math.max(w, 1), '0').slice(-Math.max(w, 1));
  const pats = seg ? digitPatterns(Math.max(d, 1), n) : [];
  const ports = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null },
    ...(w ? [{ name: 'led', dir: 'out', width: w, msb: w - 1, lsb: 0 }] : []),
    ...(seg ? [{ name: 'seg', dir: 'out', width: 7, msb: 6, lsb: 0 }] : []),
    ...(d ? [{ name: 'an', dir: 'out', width: d, msb: d - 1, lsb: 0 }] : []),
    ...(dp ? [{ name: 'dp', dir: 'out', width: 1, msb: null, lsb: null }] : [])];
  const hz = clkHz || g.CLK_HZ, half = Math.max(1, Math.round(hz / 4)), scan = Math.max(1, Math.round(hz / 1000));
  const text = lang === 'vhdl' ? vhdl({ n, w, d, seg, dp, bits, pats, half, scan, ledLow, anLow }) : verilog({ n, w, d, seg, dp, bits, pats, half, scan, ledLow, anLow });
  return { top: IDENTIFY_TOP, lang, path: `src/${IDENTIFY_TOP}.${lang === 'vhdl' ? 'vhd' : 'v'}`, text, ports, sign: identifySign(resolved, n) };
}

const HEAD = (c, n) => `${c} Silinx's identifying design (#8232): candidate ${n}'s LEDs blink ${n} in binary twice a second,
${c} its display shows "b ${n}". Generated by Silinx from the board's description.`;

function verilog({ n, w, d, seg, dp, bits, pats, half, scan, ledLow, anLow }) {
  const L = [HEAD('//', n), `module ${IDENTIFY_TOP} (`, '    input  wire clk'];
  if (w) L[L.length - 1] += ',', L.push(`    output wire [${w - 1}:0] led`);
  if (seg) L[L.length - 1] += ',', L.push('    output reg  [6:0] seg');
  if (d) L[L.length - 1] += ',', L.push(`    output reg  [${d - 1}:0] an`);
  if (dp) L[L.length - 1] += ',', L.push('    output wire dp');
  L.push(');', `    reg [31:0] tick = 0;`, '    reg blink = 1\'b0;',
    '    always @(posedge clk) begin',
    `        if (tick == ${half - 1}) begin tick <= 0; blink <= ~blink; end`,
    '        else tick <= tick + 1;',
    '    end');
  if (w) L.push(`    assign led = blink ? ${w}'b${ledLow ? [...bits].map(b => (b === '1' ? '0' : '1')).join('') : bits} : {${w}{1'b${ledLow ? 1 : 0}}};`);
  if (dp) L.push("    assign dp = 1'b1;");
  if (seg) {
    const sel = Math.max(1, Math.ceil(Math.log2(Math.max(d, 2))));
    L.push(`    reg [31:0] refresh = 0;`, `    reg [${sel - 1}:0] digit = 0;`,
      '    always @(posedge clk) begin',
      `        if (refresh == ${scan - 1}) begin refresh <= 0; digit <= ${d > 1 ? `digit == ${d - 1} ? 0 : digit + 1` : '0'}; end`,
      '        else refresh <= refresh + 1;',
      '    end',
      '    always @(*) begin',
      '        case (digit)');
    pats.forEach((p, i) => L.push(`            ${i}: seg = 7'b${p};`));
    L.push(`            default: seg = 7'b${BLANK};`, '        endcase');
    if (d) L.push(`        an = {${d}{1'b${anLow ? 1 : 0}}};`, `        an[digit] = 1'b${anLow ? 0 : 1};`);
    L.push('    end');
  }
  L.push('endmodule', '');
  return L.join('\n');
}

function vhdl({ n, w, d, seg, dp, bits, pats, half, scan, ledLow, anLow }) {
  const ports = ['        clk : in  std_logic'];
  if (w) ports.push(`        led : out std_logic_vector(${w - 1} downto 0)`);
  if (seg) ports.push('        seg : out std_logic_vector(6 downto 0)');
  if (d) ports.push(`        an  : out std_logic_vector(${d - 1} downto 0)`);
  if (dp) ports.push('        dp  : out std_logic');
  const on = ledLow ? [...bits].map(b => (b === '1' ? '0' : '1')).join('') : bits;
  const L = [HEAD('--', n), 'library ieee;', 'use ieee.std_logic_1164.all;', '', `entity ${IDENTIFY_TOP} is`, '    port (', ports.join(';\n'), '    );',
    `end entity ${IDENTIFY_TOP};`, '', `architecture rtl of ${IDENTIFY_TOP} is`,
    `    signal tick    : integer range 0 to ${half - 1} := 0;`, "    signal blink   : std_logic := '0';"];
  if (seg) L.push(`    signal refresh : integer range 0 to ${scan - 1} := 0;`, `    signal digit   : integer range 0 to ${Math.max(d, 1) - 1} := 0;`);
  L.push('begin', '    process (clk)', '    begin', "        if rising_edge(clk) then",
    `            if tick = ${half - 1} then tick <= 0; blink <= not blink;`, '            else tick <= tick + 1;', '            end if;');
  if (seg) L.push(`            if refresh = ${scan - 1} then`, '                refresh <= 0;',
    d > 1 ? `                if digit = ${d - 1} then digit <= 0; else digit <= digit + 1; end if;` : '                digit <= 0;',
    '            else refresh <= refresh + 1;', '            end if;');
  L.push('        end if;', '    end process;');
  if (w) L.push(`    led <= "${on}" when blink = '1' else (others => '${ledLow ? 1 : 0}');`);
  if (dp) L.push("    dp <= '1';");
  if (seg) {
    L.push('    with digit select seg <=');
    pats.forEach((p, i) => L.push(`        "${p}" when ${i},`));
    L.push(`        "${BLANK}" when others;`);
    if (d) {
      L.push('    process (digit)', '    begin', `        an <= (others => '${anLow ? 1 : 0}');`, `        an(digit) <= '${anLow ? 0 : 1}';`, '    end process;');
    }
  }
  L.push('end architecture rtl;', '');
  return L.join('\n');
}

/**
 * The project the Silinx toolchain builds for candidate `n` on the board `resolved`: { project (its flow's: name, device,
 * board, top, files, constraints), files (path -> text: the design and its constraints), sign }, or { error }. The local
 * server builds it in the configuration folder (server/board-identify.js), the browser edition in its worker.
 */
export function identifyProject(resolved, n) {
  const d = identifyDesign(resolved, n);
  if (d.error) return d;
  const dev = resolved.device, board = { ...resolved.board, device: dev, resources: resolved.resources };
  const constraints = `constraints/identify${constraintsExtOf(dev)}`;
  const project = { name: `identify-${n}`, device: dev, board: resolved.board.id, top: d.top, files: [{ path: d.path, lang: d.lang, role: 'design' }], constraints, impl: {} };
  return { project, files: { [d.path]: d.text, [constraints]: boardConstraintsFile(d.top, d.ports, board).text }, sign: d.sign };
}
