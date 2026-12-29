// Every message a drawing's check can give has its Portuguese (#11553): an ASM chart's Validate, a state diagram's,
// Check Schematic, a truth table's names. A message of each wording as the core makes it; the core's sources read for the
// texts their messages are made of (check-message-parts.js), so a wording added or changed there with no message here
// fails, and a message here with no translation, or with English left in it, fails. The Petri nets' and the circuits' are
// in web-i18n.test.js (#5185).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { partsOf } from './check-message-parts.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, diagText, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const core = (f) => fs.readFileSync(new URL(`../core/${f}`, import.meta.url), 'utf8');
/** A source's text from the line that has `from` to the next one that has `to`. */
const section = (f, from, to) => {
  const s = core(f), i = s.indexOf(from), j = to ? s.indexOf(to, i + from.length) : s.length;
  assert.ok(i >= 0 && j > i, `${f}: ${from} … ${to}`);
  return s.slice(i, j);
};
// (the words of English a translation may not keep: outside its quoted names)
const ENGLISH = /\b(the|is|are|its|not|has|have|and|or|of|to|with|from|by|be|cannot|must|width|pin|port|net|state|wire|unused|value|values|only|connected)\b/;
const bare = (s) => s.replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""').replace(/\([^()]*(?:p\.ex\.|downto)[^()]*\)/g, '');

/** What is wrong with `messages`, made of the texts of `sources` ([[file, its text, the calls that say a message]…]). */
function problems(messages, sources) {
  const all = messages.join('\n'), out = [];
  for (const [f, src, opens] of sources) {
    const parts = partsOf(src, opens);
    assert.ok(parts.length, `${f}: no message found`);
    for (const { text } of parts) if (!all.includes(text)) out.push(`${f}: no message here says '${text}'`);
  }
  for (const m of messages) {
    const pt = t(m);
    if (pt === m) out.push(`not translated: ${m}`);
    else if (ENGLISH.test(bare(pt))) out.push(`English left: ${pt}`);
  }
  return out;
}

// what is wrong in a condition or an action (core/asm-emit.js, core/asm.js), a chart's, a state diagram's or a Petri net's
const TYPING = [
  "'a' has 4 bits (3..0): index 9 is out of range", "'a' has 1 bit (0..0): index 1 is out of range", "generic 'K' cannot be indexed", "generic 'K' cannot be used as a 1-bit value", "'~' cannot be applied to a generic",
  "'<<' cannot be applied to a boolean", "'<' cannot compare booleans", "'&' cannot combine generics and literals only (use a register or a sized literal)",
  "'^' cannot combine a comparison (1 bit) with a 4-bit value; use && / || or compare the value first (e.g. x != 0)", "'&' cannot combine a comparison (1 bit) with a generic; use && / || or compare the value first (e.g. x != 0)",
  "'&' cannot combine a comparison (1 bit) with a multi-bit value; use && / || or compare the value first (e.g. x != 0)",
  "'+' combines a value clog2(N) bits wide (a width given by generics) with a 4-bit value: in + - & | ^ ~ << >> it meets only constants and values of the same width (compare it, or slice it)",
  "'-' combines a value clog2(N) bits wide (a width given by generics) with a value N + 1 bits wide: in + - & | ^ ~ << >> it meets only constants and values of the same width (compare it, or slice it)",
  "'~' cannot invert a comparison inside a 5-bit expression (the result would be 5 bits wide); use '!' for a true/false value", "~ needs a sized literal (e.g. ~4'b0011)",
  'a boolean (comparison) cannot be used as a number; use it as a condition instead', 'a boolean cannot be used as a shift amount', 'shift amount 99999999999 is too large',
  'negative literals are not supported', 'cannot negate a boolean', 'negative constant result', 'literal 2 does not fit in 1 bit',
  'literal 99 is wider than the 4-bit operand it is compared with',
];
const ASM = [
  'Module/entity name has no name', 'Clock has no name', 'Reset has no name', 'Generic has no name', 'Input has no name', 'Output has no name', 'Register has no name', 'State has no name', 'Every-cycle block has no name',
  ...['Module/entity name', 'Clock', 'Reset', 'Generic', 'Input', 'Output', 'Register', 'State', 'Every-cycle block'].map((k) => `${k} 'a__b' is not a valid identifier (letters, digits, single '_', must start with a letter)`),
  ...['Module/entity name', 'Clock', 'Reset', 'Generic', 'Input', 'Output', 'Register'].map((k) => `${k} 'signal' is a reserved word in VHDL and Verilog`),
  "Register 'a' clashes with input 'a'", "Input 'a' clashes with clock 'a'", "Input 'rst' clashes with reset 'rst'", "Output 'N' clashes with generic 'N'", "Generic 'a' clashes with output 'a'", "Clock 'state_reg' clashes with internal signal 'state_reg'",
  "Reset 'clk' clashes with clock 'clk'", "Input 'output_logic' clashes with VHDL process label 'output_logic'", "Internal register 'q_reg' clashes with input 'q_reg'", "Internal signal 'q_next' clashes with register 'q_next'",
  "Synchroniser flip-flop 'go_sync' clashes with internal register 'go_sync'", "Register 'go_meta' clashes with synchroniser flip-flop 'go_meta'", "State constant 'S_A' clashes with input 'S_A'", "Every-cycle block 'a': 'q' is not a declared input, register or generic",
  "The registers' widths call the function clog2, which clashes with input 'clog2'", "Generic 'K': default value '-1' must be a non-negative integer",
  "Input 'w' has invalid width 0 (1..256)", "Output 'w' has invalid width 0 (1..256)", "Register 'w' has invalid width 0 (1..256)",
  "Register 'cnt': width 'clog2(N' is not a valid expression (')' expected): write a number or an expression of the generics, e.g. clog2(N) or N + 1",
  ...["unexpected '%'", 'no expression', 'the expression ends too soon'].map((w) => `Register 'cnt': width 'N %' is not a valid expression (${w}): write a number or an expression of the generics, e.g. clog2(N) or N + 1`),
  "Register 'cnt': width 'clog2(n)': 'n' is not a generic of the chart (did you mean 'N'?)", "Register 'cnt': width 'M + 1': 'M' is not a generic of the chart",
  "Register 'cnt': width 'N - 5' is 0 at the generics' default values (1..256)", "Register 'cnt': width 'N - 6' is a negative value (-1) at the generics' default values", "Register 'cnt': width 'N / 0' is a division by 0 at the generics' default values",
  "Output 'y': default value 'X' must be a literal (e.g. 0, 1, 4'b1010, \"1010\")", "Register 'sh': reset value 'zz' must be a literal (e.g. 0, 1, 4'b1010, \"1010\")",
  "Output 'z': default value '\"1X0X\"' is truncated to 3 bit(s)", "Register 'cnt': reset value '9' is truncated to 3 bit(s)",
  "Decision 'y == 0': output 'y' is combinational and cannot be read (mark it 'registered' to use its value)", "Decision 'Q': 'Q' is not a declared input, register or generic (did you mean 'q'?)",
  ...TYPING.map((w) => `Decision 'a & b': ${w}`), "Case 'op +': unexpected end of expression", 'Case box has no expression (the value to test, e.g. opcode)', 'Decision box has no condition',
  "Case 'op + 1': the expression must be a signal name or a bit slice (e.g. opcode or opcode[4:3])", "Case 'K': a generic is a constant and cannot be tested",
  "Case 'cnt': 'cnt' is clog2(N) bits wide (a width given by generics): test a slice of it (e.g. cnt[1:0])", "Case 'op': exit '7': '7' does not fit in 2 bits", "Case 'op[0]': exit '7': '7' does not fit in 1 bit",
  "Case 'op': exit '1||2': empty value in '1||2'", "Case 'op': exit 'x': 'x' is not a number (write 2 binary digits, e.g. 01, or a literal such as 4 or 2'b01)", "Case 'op': value 10 is used by the exits '01|10' and '2'b10'",
  "Case 'op': 1 value(s) have no exit (e.g. 11): add them or an 'others' exit", "Case 'op': add an 'others' exit (the values of a 20-bit expression cannot all be listed)", "Case 'op[3:2]': every value has its own exit, the 'others' exit is never taken",
  "State 'A' action 'nope = 1': 'nope' is not a declared output or register", "Conditional output action 'a = 1': 'a' is an input and cannot be assigned", "Every-cycle block 'calc' action 'K = 1': 'K' is a generic (a constant) and cannot be assigned",
  "State 'A' action 'r = \"1X\"': 'r' is a register and cannot be a don't care (X): only a combinational output can", "State 'A' action 'q = X': 'q' is a registered output and cannot be a don't care (X): only a combinational output can",
  "State 'RUN' action 'y = a ^ b': 'y' is assigned more than once in the same box (the last assignment wins)", "'z' is assigned by the every-cycle blocks 'calc' and 'other' (each target may be assigned by one block only)",
  "State 'A' action 'z = \"1X0X\"': value \"1X0X\" is truncated to 3 bit(s)", "State 'COUNT' action 'y = sh': 6-bit value is truncated to 4 bits", "Conditional output action 'f = K': cannot assign an integer (generic) expression to a 1-bit target",
  "Conditional output action 'f = acc': cannot assign a 8-bit value to a 1-bit target; compare it instead (e.g. x /= 0)", "Conditional output action 'f = a << 2': cannot assign a 1-bit arithmetic result to a 1-bit target; compare it instead",
  "Duplicate node id 's1'", "Duplicate state name 'red'", "Duplicate every-cycle block name 'calc'", 'No initial (reset) state selected', "Initial state 'zzz' is not a state of the chart", 'The chart has no states', "Edge 'e1' refers to a missing node",
  ...['state', 'decision', 'case', 'output', 'every-cycle'].map((k) => `Edge 'e1' uses port 'x' which a ${k} box does not have`), "Decision 'go' has more than one 'true' exit", "State 'A' has more than one 'next' exit",
  "Every-cycle block 'calc': a path reaches state 'IDLE' (the paths of an every-cycle block end without a next state: leave the exit unconnected)", "Every-cycle block 'calc': loop through decision/output boxes (an every-cycle block must not loop)",
  "Every-cycle block 'blk': case boxes are not supported in every-cycle blocks (use decision boxes)", "Every-cycle block 'calc' cannot be entered: connections may only leave an every-cycle block",
  "Decision 'go' has no exits (it has no effect)", "Decision 'go' has no exits (needs a 1 and a 0 branch)", "Decision 'go' has no 1 (true) branch", "Decision 'b && cnt != 0' has no 0 (false) branch", "Case 'op' has no exits (connect one exit per value, or 'others')",
  "Decision 'op == 0': both branches go to the same box (the decision has no effect)", "State 'red' has no exit (next state path)", "Conditional output box 'z = 1, ...' has no exit", 'Conditional output box has no exit',
  "Loop through decision/output boxes without a state (in the block of state 'A')", "Decision 'a' belongs both to the block of state 'RUN' and to Every-cycle block 'calc'", "Case 'op' is shared by the every-cycle blocks 'a', 'b'",
  "Conditional output box 'z = 1' is shared by the blocks of A, B (logic will be duplicated per state)", "Case 'op' cannot be reached from any state or every-cycle block", "Decision 'a' cannot be reached from any state or every-cycle block", "State 'B' is unreachable from the initial state",
];
const analyze = section('asm.js', 'export function analyze', 'export function describe');
test('#11553 every message of an ASM chart\'s Validate in Portuguese', () => {
  assert.deepEqual(problems(ASM, [
    ['asm.js', analyze, ['err(', 'warn(']], ['asm.js parseCaseChoices', section('asm.js', 'export function parseCaseChoices', '\n}'), ['error: ']],
    ['asm-graph.js', core('asm-graph.js'), ['err(', 'warn(', "add('info', "]], ['asm-width.js', section('asm-width.js', 'export function registerWidth', '\n}'), ['error: ']],
    ['asm-width.js parseWidth', section('asm-width.js', 'export function parseWidth', '\n}'), ['error: ', 'throw new Error(']], ['asm-emit.js', core('asm-emit.js'), ['ctx.error(', 'ctx.warn(']],
  ]), []);
});

const FSM = [
  ...['The module name', 'The clock', 'The reset', 'Input', 'Output', 'State'].flatMap((k) => [`${k} has no name`, `${k} '2go' is not a valid name: use a letter, then letters, digits and single _ (not at the end)`, `${k} 'entity' is a reserved word in VHDL`]),
  "The name 'X' is used twice: it is also an input (letter case does not count)", "Input 'd': the width must be a whole number from 1 to 32", "Output 'z': the default value 'x' must be a constant (e.g. 0, 1, 4'b1010, 5)",
  "Output 'z': the default value 9 does not fit in 1 bit(s)", "Two states are named 'a' (letter case does not count)", 'A transition starts or ends at a state that does not exist', 'The initial (reset) state is not set',
  'The diagram has no states: double-click the drawing to add one', "State A: 'q' is not an output", "State A: the value 6 of z does not fit in 1 bit(s)", "Transition A → B: the value 'x' of z must be a constant (e.g. 0, 1, 4'b1010, 5)",
  "Transition A → B: the condition 'x &&' is not valid (column 5: unexpected end of expression)", "Transition a → A: 'z' is an output; conditions can only test inputs", "Transition S0 → S1: 'x' in the condition 'x' is not an input",
  ...TYPING.filter((w) => !/generic/.test(w)).map((w) => `Transition A → B: ${w}`), 'Transition A → B: a ^ b & c is read as a ^ (b & c) here; in a truth table it is (a ^ b) & c: write the parentheses',
  'State B has 2 otherwise transitions (else, @else, default, others, otherwise, true, 1 or no condition), to A, C; a state has one at most', 'State S0 cannot be reached from the initial state A',
  'State A has no exit: once there, the machine stays in it until a reset', "Transition S1 → S2 is never taken: its condition 'x && !x' is never true", 'Transition WAIT → RUN is never taken: the transitions listed before it are always taken first',
  "State B: the transitions to C ('sel == 2') and to A ('!x') are both true when x=0, sel=10; the one listed first (to C) is taken", "Output 'y' is never set: it always keeps its default value 0",
  'State B has no code: in the encoding of the user\'s each state has its own', "State B: its code '0x0' must be binary digits (0 and 1)", 'State B: its code has 33 bits; a code has 32 at most', 'States B and C have the same code 100',
  'States A (0) and B (00) have the same code once zero-extended to 3 bits: 000',
];
test('#11553 every message of a state diagram\'s Check in Portuguese, a condition\'s operands and widths too', () => {
  assert.deepEqual(problems(FSM, [['fsm.js', section('fsm.js', 'export function validateFsm', '\n}'), ["add('error', ", "add('warning', "]], ['fsm-codes.js', core('fsm-codes.js'), ['add(', 'message: ']],
    ['fsm.js outputProblems', section('fsm.js', 'export function outputProblems', '\n}'), ['out.push(']]]), []);
});

const OUT = "(its ports: added n, o2; removed a; direction changed b)";
const SCH = [
  "U1: module 'sub' not found in the project", 'U1: no module selected', "net name 'a' is not attached to a wire", "invalid net name '2a'", "net of I/O marker 'a' also named 's' (marker name used)", 'net has several names: s, t', "width mismatch on net 'd': 4 vs 1 bits",
  "net 'y' has 2 drivers (U1.O, port y)", "net 'y' is driven by U1.O and by the tri-state output U2.O: only tri-state outputs and bidirectional pins may share a net", "net 'y' is driven by port y and by the tri-state outputs U2.O, U3.O: only tri-state outputs and bidirectional pins may share a net",
  "net 't' has no driver (read by U2.I, port t)", 'dangling wire not connected to any pin', "dangling wires (net 'k') not connected to any pin", "net 's' connects only U1.O", "net 's' connects only port s",
  "bus tap T1 is the wrong way round: its output O (1 bit) touches the 8-bit bus 'a' and is not connected to it; the bus goes to its input I", "bus tap T1 is the wrong way round: its output O (2 bits) touches the 8-bit bus 'a' and is not connected to it; the bus goes to its input I",
  "bus tap U1 takes bit 4, outside its bus 'a' (3 downto 0)", "bus tap U1 takes bits 5..4, outside its bus 'a' (3 downto 0)", "bus tap T1 takes bit 1, outside its bus 'a' (one bit, 0)", "net name 'a(5)' is outside its bus 'a' (3 downto 0)",
  "bus 'a' is driven by U1.O and, through bus tap T1, by its bit wire", "bus 'a' is driven by port a and, through bus taps T1, T2, by their bit wires", 'input pin a of U1 (m) is not connected', "I/O marker 'a' is not connected",
  `U1: the symbol of module 'sub' is out of date ${OUT}: Update Symbol`, "U1: the symbol of module 'sub' is out of date (its symbol changed): Update Symbol", "U1: pin a is connected, but module 'sub' no longer has that port: Update Symbol, then connect it again",
  "U1: pin b is connected, but module 'sub' has that port in the other direction now: Update Symbol, then connect it again", 'bus tap T1: its MSB (1) is below its LSB (2): a bus tap takes the bits MSB downto LSB', "'signal' is a reserved word of VHDL and Verilog: rename it",
  "duplicate I/O marker 'L': an I/O marker is a port of the module, drawn once; to use L in other places, give those wires the net name L and delete this marker",
  // its instances and arrays (core/sch-array.js)
  "duplicate instance name 'r'", "duplicate instance name 'r_1': a copy of r(1:0) has it", "reg(7:0): output Q of its 8 copies drives the 1-bit net 'n_Q': connect it to a 8-bit bus",
  "reg(7:0): pin CE is shared by its 8 copies, but its net 'n_CE' is 8 bits wide: connect it to a 1-bit net, or untick it in Shared pins",
  "reg(7:0): pin C is shared by its 8 copies: its net 'clk' is 1 bit wide; tick it in Shared pins, or connect it to a 8-bit bus", "reg(7:0): pin D is shared by its 8 copies: its net 'd' is 2 bits wide; tick it in Shared pins, or connect it to a 16-bit bus",
  // its HDL's (core/schdoc-hdl*.js)
  'HDL blocks contain VHDL code: generate VHDL (or rewrite the blocks)', 'HDL blocks contain VERILOG code: generate VERILOG (or rewrite the blocks)', 'declarations kept from the VHDL source were skipped',
  "module name '1x' is not a valid identifier, using 'x1x'", "I/O marker name '1a' is not a valid VHDL identifier", "instance name '1u' is not a valid VHDL identifier", "net name '1n' is not a valid VERILOG identifier", "I/O markers 'a' and 'b' are on the same net",
  'U1: input A unconnected, tied to 0', 'U1: input CE unconnected, tied to 1 (always enabled)', 'U1: input CE unconnected, always enabled', 'U1: input R unconnected, inactive', "U1: input a of 'sub' is unconnected",
  "K1: invalid constant value 'zz'", 'K1: constant value \'110\' is decimal 110, "10" in 2 bits; for binary write 0b110', 'K1: constant value \'10\' is decimal 10, "0" in 1 bit; for binary write 0b10', "bus tap U1 takes bit 1 of 'a' but its wire is named a(0)", "bus tap U1 takes bits 2..1 of 'a' but its wire is named a(0)",
  'U1: output Q not connected, skipped', 'U1: output not connected, gate skipped', 'U1: output not connected, tri-state buffer skipped', 'U1: no output connected, skipped', "h1: pin a is wired to net 'b' but 'a' is also another net", 'h1: HDL block is empty', "U1: unknown symbol type 'foo' skipped",
  "module name 'RAMB16_S9' is the name of the primitive U1 instances: rename the schematic", 'U1: no RAMB16_S9_S4: port A must not be wider than port B (RAMB16_S4_S9 with the ports swapped)', "U1: SIM_MODE = 'x' is not a value of RAMB16_S9's SIM_MODE (SAFE, FAST)",
  'U1: contents: 9000 words: the memory has 2048 words of 8 bits', "U1: contents: word 0 'zz' is not hexadecimal", "U1: contents: word 0 'fff' is wider than 8 bits", 'U1: contents ignored (port A unused, DATA_WIDTH_A = 0)', "U1: DCM_SP's outputs CLKFX and CLK2X cannot both be used: connect one of them",
  // a symbol's own drawing's, its instance's name first (core/schdoc-hdl-symbol.js)
  'U2: input pin B of U1 (add) is not connected', "U2: net 't' has no driver (read by U2.I)",
  // its Try it's (core/schlive.js)
  'The schematic is empty: nothing to simulate.', 'HDL generation failed: The schematic is empty: nothing to simulate.', "cannot elaborate 'top'", "Cannot build the simulation model: cannot elaborate 'top'",
  "generated wrap.vhd:16: module/entity 'half' not found (instance 'u_half')", "src/half.vhd:3: expected 'begin' but found end of file",
];
test('#11553 every message of Check Schematic, and of a Try it it refuses, in Portuguese', () => {
  assert.deepEqual(problems(SCH, [
    ...['schdoc.js', 'schdoc-hdl.js', 'schdoc-hdl-more.js', 'schdoc-hdl-symbol.js', 'schdoc-hdl-cases.js'].map((f) => [f, core(f), ['message: ']]),
    ['sch-array.js', core('sch-array.js'), ['message: ', 'sharedWarning = (e, inst, net) => ']], ['sch-array.js arrayedError', section('sch-array.js', 'export function arrayedError', '\n}'), ['return ']],
    ['schlive.js', section('schlive.js', 'const err = ', '\n}'), ['err(']],
    ['primitives.js', core('primitives.js'), ["RAMB16_PORTS[a][0], inits: 64 }, error: "]], ['primitives.js initWords', section('primitives.js', 'export function initWords', '\n}'), ['throw new Error(']],
  ]), []);
});

const TT = [
  "'1x' is not a valid module name", "'a__b' is not a valid VHDL module name (a letter, then letters, digits and single _, not at the end)", 'a truth table has 1 to 8 inputs', 'a truth table has at least 1 output',
  'the truth table has 2048 values (outputs × 2^inputs), more than the limit of 1024', "'2x' is not a valid name (a letter, then letters, digits and single _; not a VHDL/Verilog keyword)", "the name 'a' is used twice",
];
test('#11553 every message of a truth table\'s names in Portuguese', () => {
  assert.deepEqual(problems(TT, [['logic.js', section('logic.js', 'export function validateTable', '\n}'), ['e(']], ['logic.js valuesError', section('logic.js', 'const valuesError', '\n}'), ['return ']]]), []);
});

test('#11553 the checks run on drawings: each message whole, in Portuguese', async () => {
  const { validate } = await import('../core/asm.js');
  const { validateFsm } = await import('../core/fsm.js');
  const { netlist, generateHdl } = await import('../core/schdoc.js');
  const { validateTable } = await import('../core/logic.js');
  const pt = (l) => l.map((d) => `${d.severity}: ${t(d.message)}`);
  const chart = { name: 'c', clock: 'clk', reset: { name: 'rst' }, inputs: [{ name: 'go', width: 1 }, { name: 'a', width: 4 }], outputs: [{ name: 'y', width: 1 }], initial: 's1',
    nodes: [{ id: 's1', type: 'state', name: 'A', actions: ['a = 1'] }, { id: 'd1', type: 'decision', cond: '-(a == 2)' }, { id: 's2', type: 'state', name: 'B', actions: ['y = a'] }],
    edges: [{ id: 'e1', from: 's1', to: 'd1' }, { id: 'e2', from: 'd1', port: 'true', to: 's1' }] };
  assert.deepEqual(pt(validate(chart)).sort(), [
    "error: A decisão '-(a == 2)' não tem ramo 0 (falso)", "error: Ação 'a = 1' do estado 'A': 'a' é uma entrada e não pode ser atribuída",
    "error: Ação 'y = a' do estado 'B': não se pode atribuir um valor de 4 bits a um destino de 1 bit; compare-o antes (p.ex. x /= 0)", "error: Decisão '-(a == 2)': não se pode negar um booleano",
    "error: O estado 'B' não tem saída (caminho para o estado seguinte)", "warning: O estado 'B' não pode ser alcançado a partir do estado inicial"].sort());
  const fsm = { name: 'f', clock: 'clk', reset: { name: 'rst' }, inputs: [{ name: 'a', width: 4 }], outputs: [], initial: 's1', states: [{ id: 's1', name: 'A' }, { id: 's2', name: 'B' }],
    transitions: [{ id: 't1', from: 's1', to: 's2', cond: 'a[9]' }, { id: 't2', from: 's2', to: 's1', cond: '' }] };
  assert.deepEqual(pt(validateFsm(fsm).filter((d) => d.severity === 'error')), ["error: Transição A → B: 'a' tem 4 bits (3..0): o índice 9 está fora do intervalo"]);
  const doc = { name: 'gates', lang: 'vhdl', symbols: [{ id: 's1', type: 'and2', name: 'U1', x: 200, y: 200, params: {} }], ports: [{ id: 'p1', name: 'a', dir: 'in', width: 1, x: 0, y: 0 }], wires: [], labels: [] };
  assert.deepEqual(pt(netlist(doc).diagnostics).sort(), ['warning: o marcador de E/S \'a\' não está ligado', 'warning: o pino de entrada I0 de U1 (and2) não está ligado', 'warning: o pino de entrada I1 de U1 (and2) não está ligado']);
  assert.ok(pt(generateHdl(doc, { lang: 'vhdl' }).diagnostics).includes('warning: U1: a entrada I0 não está ligada, fica a 0'));
  assert.deepEqual(pt(validateTable({ name: 't', lang: 'vhdl', inputs: ['a', '2x'], outputs: ['a'] })), [
    "error: '2x' não é um nome válido (uma letra, seguida de letras, dígitos e _ simples; não uma palavra reservada do VHDL/Verilog)", "error: o nome 'a' é usado duas vezes"]);
});

test('#11553 a schematic\'s check line drawn in the language, its tag kept; its HDL\'s own error too, a text with none as it is', async () => {
  globalThis.addEventListener ??= () => {};
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
  const { checkText } = await import('../web/js/tasks-check.js');
  assert.equal(checkText("WARNING: net 'a' has no driver (read by U1.I0, port y)"), "WARNING: a rede 'a' não tem fonte (lida por U1.I0, porto y)");
  assert.equal(checkText('ERROR: U1: no module selected'), 'ERROR: U1: nenhum módulo escolhido');
  assert.equal(checkText("ERROR: expected 'begin' but found end of file"), `ERROR: ${diagText("expected 'begin' but found end of file")}`);
  assert.notEqual(diagText("expected 'begin' but found end of file"), "expected 'begin' but found end of file");
  assert.equal(checkText('INFO: xyz'), 'INFO: xyz');
  // (its place first, an HDL source's only: the error translated once, another file's line as it is)
  const E = "expected 'begin' but found end of file", X = "module/entity 'half' not found (instance 'u')";
  for (const f of ['src/half.vhd', 'a.vhdl', 'b.v', 'c.sv', 'd.vh', 'e.svh']) assert.equal(t(`${f}:3: ${E}`), `${f}:3: ${diagText(E)}`);
  assert.equal(t(`generated wrap.vhd:16: ${X}`), `wrap.vhd gerado:16: ${diagText(X)}`);
  assert.equal(t("src/half.vhd:3: cannot elaborate 'top'"), "src/half.vhd:3: não foi possível elaborar 'top'");
  for (const f of ['main.c', 'main.py', 'lab.ino', 'notes.txt']) assert.equal(t(`${f}:3: ${E}`), `${f}:3: ${E}`);
});

test('#11553 a line that starts with a name but is no instance\'s message keeps its own translation', () => {
  assert.equal(t('U1: no module selected'), 'U1: nenhum módulo escolhido');
  assert.equal(t('reg(7:0): input CE unconnected, always enabled'), 'reg(7:0): a entrada CE não está ligada, sempre ativa');
  assert.equal(t('uno: no program in its folder uno/'), 'uno: não tem nenhum programa na sua pasta uno/');
  assert.equal(t('n: no firmware: a .hex or an .elf of the project'), 'n: sem firmware: um .hex ou um .elf do projeto');
});

test('#11553 partsOf: a call\'s strings and its templates\' texts, its own commas and brackets no end; a longer name\'s call not taken', () => {
  const src = "a.err(`no`); err(`the ${n === 'x, y' ? 1 : 2} (of) it`, id);\nmyerr('not this'); d({ message: 'say \\'it\\'', x: 'or this' });";
  assert.deepEqual(partsOf(src, ['err(', 'message: ']), [
    { line: 1, text: 'the ' }, { line: 1, text: ' (of) it' }, { line: 2, text: "say 'it'" }]);
});
