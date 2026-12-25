// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq board's PS program loaded over JTAG and started (#4687, part 3): its ELF (core/zynq-ps-compile.js psElf) into the
// on-chip memory through the ARM DAP's AHB-AP, after Silinx's ps7_init (core/zynq-ps7.js: the clocks, the MIO), CPU 0
// halted and started at the program's entry through the APB-AP's debug registers (core/arm-dap.js).
//
// Programming a board is where a mistake costs most, so the writes are bounded twice: the plan (psLoadPlan) is checked
// whole before the first JTAG transaction (planRefusal: every ps7_init write a register of the SLCR, every segment in
// the OCM's low 192 KB, 4-aligned, the entry there), and every write the DAP makes goes through the plan's guard
// (writeGuard), which refuses an address outside those, and outside CPU 0's debug registers on the APB-AP. Nothing is
// written before the plan passes.
//
// A program linked in the DDR (#4692: its PS's `mem`, core/zynq-ps-memory.js) has the plan's `ddr`: after ps7_init the DDR's
// set-up (core/zynq-ps-ddr.js), its writes registers of the SLCR or of the DDR controller, then words written over the
// memory and read back (a byte lane not trained, an address line wrong: said, the program not written), then its segments,
// in the DDR alone. Not tried on a board.
//
// The PL (#10758): after the set-up, ps7_init's own `post` (the PS-PL level shifters enabled, the PL's resets released), as
// both are off from the reset (UG585), only when the PL is configured: its DONE read in the DevC's INT_STS.
// That bit is a flag, which stays set after the PL is cleared (#10825): it is written a 1 first, which clears it unless the
// PL's DONE is still high (UG585: a flag is cleared by a 1, once its condition is no longer true), then read.
// On an empty PL they stay as they are and the program still starts. Read in UG585, not seen on a board.
// Isomorphic module (browser + Node).
import { ps7Init } from './zynq-ps7.js';
import { DDRC_WINDOW, DDR_START, ddrInit, ddrTest, wrongLanes } from './zynq-ps-ddr.js';
import { OCM_MEMORY, psMemory } from './zynq-ps-memory.js';
import { ArmDap, CortexA9, AHB_AP, APB_AP, CPU0_DEBUG, DBG } from './arm-dap.js';

/** The SLCR's registers: [start, end) (UG585, appendix B). */
export const SLCR_WINDOW = [0xf8000000, 0xf8001000];
/** The registers ps7_init's `post` writes, and only these: the SLCR's lock and unlock, the level shifters, the PL's resets. */
export const POST_REGS = Object.freeze([0xf8000004, 0xf8000008, 0xf8000900, 0xf8000240]);
/** The PL's DONE: devcfg.INT_STS's PCFG_DONE_INT, "Bitstream programming is complete and PL is in user mode" (UG585, PL
 *  Initialization and Configuration Registers, and its power-up sequence, which reads it before the shifters). */
export const PL_DONE = Object.freeze({ reg: 'INT_STS', addr: 0xf800700c, mask: 0x4 });
/** The one write of that register: a 1 to that flag alone (#10825), its others left. */
const PL_DONE_CLEAR = Object.freeze({ op: 'write', reg: PL_DONE.reg, addr: PL_DONE.addr, value: PL_DONE.mask });
const hex = (n) => `0x${(n >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
const OPS = ['write', 'mask', 'poll'];
const DDR_LIMIT = 0x40000000;   // (the end of the DDR's addresses, UG585's address map)
const DEBUG_REGS = new Set(Object.values(DBG).map((r) => CPU0_DEBUG + r));

/** A segment's bytes as little-endian words (its last one padded with zeros). */
export function wordsOf(bytes) {
  const n = Math.ceil(bytes.length / 4), w = new Uint32Array(n);
  for (let i = 0; i < bytes.length; i++) w[i >> 2] |= bytes[i] << ((i & 3) * 8);
  return w;
}

/**
 * The plan of a load: { init (ps7_init's writes, its board's PS), done (its DONE's flag cleared, before it is read), post (its writes once the PL is configured), blocks ([{ addr, words }]: the ELF's segments), entry,
 * clocks, memory (where its segments are, psMemory's), ddr ({ init, test }: its set-up and the words that try it, a program's
 * in the DDR) } or { error }. `elf`: psElf's result; `ps`: the board's PS (core/zynq-ps.js psOfBoard).
 */
export function psLoadPlan({ elf, ps }) {
  if (!elf || elf.error) return { error: elf?.error || 'no program to load' };
  const p7 = ps7Init(ps);
  if (p7.error) return { error: `its PS cannot be set up: ${p7.error}` };
  const blocks = elf.segments.filter((s) => s.bytes.length).map((s) => ({ addr: s.addr, words: wordsOf(s.bytes) }));
  const memory = psMemory(ps);
  if (memory.error) return { error: `its DDR cannot be used: ${memory.error}` };
  const plan = { init: p7.init, done: PL_DONE_CLEAR, post: p7.post, blocks, entry: elf.entry, clocks: p7.clocks, memory, ...(memory.id ? { ddr: { init: ddrInit(ps).init, test: ddrTest(memory.end) } } : {}) };
  const why = planRefusal(plan);
  return why ? { error: why } : plan;
}

/** Why the plan must not run (an address outside its bounds), or null. Checked before any write. */
export function planRefusal({ init = [], done, post = [], blocks = [], entry, memory: m = OCM_MEMORY, ddr = null }) {
  const inside = (a, [start, end]) => a >= start && a < end && !(a & 3);
  for (const o of init) {
    if (!OPS.includes(o.op)) return `ps7_init: an operation ${o.op} not known`;
    if (!inside(o.addr, SLCR_WINDOW)) return `ps7_init: ${hex(o.addr)} (${o.reg}) is not a register of the SLCR`;
  }
  if (done?.op !== 'write' || done.addr !== PL_DONE.addr || done.value !== PL_DONE.mask) return `the PL's DONE: only ${hex(PL_DONE.mask)} is written in ${hex(PL_DONE.addr)} (${PL_DONE.reg}), its flag cleared`;
  for (const o of post) {
    if (o.op !== 'write' && o.op !== 'mask') return `ps7_init's post-configuration: an operation ${o.op} not known`;
    if (!POST_REGS.includes(o.addr)) return `ps7_init's post-configuration: ${hex(o.addr)} (${o.reg}) is neither the level shifters' nor the PL's resets' register`;
  }
  // (a memory of the plan's own: the OCM's low part, or the DDR, where both see it, set up by the plan)
  if (m.id ? !ddr || m.start !== DDR_START || !(m.end > m.start && m.end <= DDR_LIMIT) : m.start !== OCM_MEMORY.start || m.end !== OCM_MEMORY.end) return `its memory ${hex(m.start)}–${hex(m.end - 1)}: neither the on-chip memory nor a DDR set up`;
  for (const o of ddr?.init ?? []) {
    if (!OPS.includes(o.op)) return `the DDR's set-up: an operation ${o.op} not known`;
    if (!inside(o.addr, SLCR_WINDOW) && !inside(o.addr, DDRC_WINDOW)) return `the DDR's set-up: ${hex(o.addr)} (${o.reg}) is not a register of the SLCR or of the DDR controller`;
  }
  for (const [a] of ddr?.test ?? []) if (!inside(a, [m.start, m.end])) return `the DDR's test at ${hex(a)}: outside it`;
  for (const b of blocks) {
    const end = b.addr + b.words.length * 4;
    if (b.addr & 3) return `a segment at ${hex(b.addr)}: not 4-aligned`;
    if (b.addr < m.start || end > m.end) return `a segment at ${hex(b.addr)}–${hex(end - 1)}: outside ${m.name}'s ${hex(m.start)}–${hex(m.end - 1)}`;
  }
  if (!(entry >= m.start && entry < m.end)) return `its entry ${hex(entry)}: outside ${m.name}`;
  return null;
}

/** The plan's guard of every write (core/arm-dap.js's): on the AHB-AP, a register ps7_init (its `post` too) or the DDR's set-up writes or
 *  words in the plan's memory (the OCM's low part, or the DDR), or the one value that clears the PL's DONE's flag; on the APB-AP, CPU 0's debug registers; anything else refused, throwing. */
export function writeGuard({ init = [], post = [], memory: m = OCM_MEMORY, ddr = null }) {
  const regs = new Set([...init, ...post, ...(ddr?.init ?? [])].map((o) => o.addr >>> 0));
  return (ap, addr, words = 1, values = []) => {
    const a = addr >>> 0, end = a + words * 4;
    if (ap === AHB_AP && words === 1 && a === PL_DONE.addr && values[0] === PL_DONE.mask) return;
    if (ap === AHB_AP && ((words === 1 && regs.has(a)) || (a >= m.start && end <= m.end))) return;
    if (ap === APB_AP && words === 1 && DEBUG_REGS.has(a)) return;
    throw new Error(`ARM DAP: a write to ${hex(a)}${words > 1 ? ` (${words} words)` : ''} on the ${ap === AHB_AP ? 'AHB' : ap === APB_AP ? 'APB' : `AP ${ap}`}-AP refused: outside the PS program's bounds`);
  };
}

/** What a register that never reads what is polled may mean. */
export const pollWhy = (reg) => ({ PLL_STATUS: 'a PLL not locked?', DDRIOB_DCI_STATUS: 'the DDR\'s I/Os not calibrated?', mode_sts_reg: 'the DDR not started or not trained?' }[reg] ?? 'not ready?');
/** The DDR's polls' reads, times ps7_init's: its calibration takes 1 to 2 ms, its start and its training more. */
export const DDR_POLLS = 10;

// one of ps7_init's operations through the AHB-AP, or of the DDR's set-up (`what`): a write, a read-modify-write, a poll of
// its mask's bits until they are its value
async function runOp(dap, o, { tries, what } = {}) {
  if (o.op === 'write') return dap.write(AHB_AP, [[o.addr, o.value]]);
  if (o.op === 'mask') { const v = await dap.read(AHB_AP, o.addr); return dap.write(AHB_AP, [[o.addr, ((v & ~o.mask) | (o.value & o.mask)) >>> 0]]); }
  for (let i = 0; i < tries; i++) if (((await dap.read(AHB_AP, o.addr)) & o.mask) >>> 0 === o.value) return;
  throw new Error(`${what}: ${o.reg} (${hex(o.addr)}) never ${o.value === o.mask ? `set its bits ${hex(o.mask)}` : `read ${hex(o.value)} in its bits ${hex(o.mask)}`} (${pollWhy(o.reg)})`);
}

// the DDR set up, then tried: every word of its test written before the first is read back
async function startDdr(dap, { init, test }, memory, { tries }) {
  for (const o of init) await runOp(dap, o, { tries, what: 'the DDR\'s set-up' });
  await dap.write(AHB_AP, test);
  for (const [a, v] of test) {
    const got = await dap.read(AHB_AP, a);
    if (got !== v) throw new Error(`the DDR at ${hex(a)} reads ${hex(got)}, not ${hex(v)} (its byte lane ${wrongLanes(got, v, memory.busBits).join(' and ')}): the program not loaded`);
  }
}

/**
 * The plan run on a board's JTAG chain (`chain`: core/adept.js Chain, initialised, its DAP in it): the DAP powered up,
 * CPU 0 halted with its MMU and caches off, ps7_init, its `post` when the PL is configured (its DONE's flag cleared, then read), the segments written and read back, CPU 0 started at the entry.
 * Refused, before any write, when planRefusal says why. log(line): its steps. { words, entry, pl (whether the PL is configured) }.
 */
export async function loadPs(chain, plan, { log = () => {}, verify = true, pollTries = 100, idle } = {}) {
  const why = planRefusal(plan);
  if (why) throw new Error(`the PS program is not loaded: ${why}`);
  const dap = new ArmDap(chain, { guard: writeGuard(plan), ...(idle ? { idle } : {}) });
  const cpu = new CortexA9(dap);
  await dap.powerUp();
  await cpu.halt();
  await cpu.plainMemory();
  log('CPU 0 halted, its MMU and caches off.');
  const { memory = OCM_MEMORY, ddr = null } = plan;
  for (const o of plan.init) await runOp(dap, o, { tries: pollTries, what: 'ps7_init' });
  log(`ps7_init: ${plan.init.length} register operations of the SLCR (the MIO, the PLLs, the clocks).`);
  if (ddr) {
    await startDdr(dap, ddr, memory, { tries: pollTries * DDR_POLLS });
    log(`The DDR: set up by ${ddr.init.length} register operations, trained, and tried with ${ddr.test.length} words over its ${memory.end / 2 ** 20} MB.`);
  }
  await runOp(dap, plan.done);
  const pl = ((await dap.read(AHB_AP, PL_DONE.addr)) & PL_DONE.mask) !== 0;
  if (pl) for (const o of plan.post ?? []) await runOp(dap, o, { tries: pollTries, what: 'ps7_init\'s post-configuration' });
  log(pl ? 'The PL is configured: its level shifters enabled, its resets released.' : 'The PL is not configured: its level shifters and its resets left as they were.');
  let words = 0;
  for (const b of plan.blocks) {
    await dap.writeBlock(AHB_AP, b.addr, b.words);
    if (verify) {
      const got = await dap.readBlock(AHB_AP, b.addr, b.words.length);
      const bad = got.findIndex((w, i) => w !== b.words[i]);
      if (bad >= 0) throw new Error(`${memory.name} at ${hex(b.addr + bad * 4)} reads ${hex(got[bad])}, not ${hex(b.words[bad])}: the program not loaded`);
    }
    words += b.words.length;
  }
  log(`The program: ${words * 4} bytes written to ${memory.name}${verify ? ' and read back' : ''}.`);
  await cpu.startAt(plan.entry);
  log(`CPU 0 started at ${hex(plan.entry)}.`);
  return { words, entry: plan.entry, pl };
}

/**
 * The console's line of a load on the PL's state (`pl`: loadPs's, or the script's, core/zynq-ps-openocd.js plOf) for the
 * device `node`: a warning when its program uses the PL (its register map, its function in the PL, its EMIO lines) and
 * there is none. The load alone enables the shifters: a PL configured after it needs the program run again.
 */
export function psPlLine(node, pl) {
  if (pl) return `${node.id}: its PL is configured: its level shifters enabled, its resets released.`;
  return node.psMap || node.psFn || node.psEmio
    ? `WARNING: ${node.id}: its PL is not configured, which this program uses: configure the PL, then Run PS Program again.`
    : `${node.id}: its PL is not configured: its level shifters and resets left as they were. If you configure it now, Run PS Program again to connect the two.`;
}
