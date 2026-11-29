// Silinx - a PIC24 node's assembly program built by silinx-pic24's own assembler (#5932, part of #5893): the node's folder
// holds assembly (.s, .asm) and no C, so no XC16 is needed: assembled and linked as XC16's linker places it
// (packages/silinx-pic24/src/asm.js assembleProgram, xc16-as's syntax, #5931), in the browser and on the local server alike;
// a node with C stays XC16's (core/xc16-compile.js, #5482).
import { relInNode } from './system-layout.js';
import { assembleProgram, asmMessage } from '../packages/silinx-pic24/src/asm.js';
import { parseHex } from '../packages/silinx-pic24/src/hex.js';
import { CONFIG_WORDS } from '../packages/silinx-pic24/src/device.js';

const ASM = /\.(s|asm)$/i, C = /\.(c|S)$/;

/**
 * The node's assembly program: { main (its .s / .asm: the one named as its firmware, else the only one), hex (the .hex it
 * makes: its firmware when that is a .hex, else `<id>/<name>.hex`), sources (its assembly files) } when its folder has
 * assembly and no C (nor a .S, which XC16 preprocesses); { error } when it has several assembly files and none is named
 * by its firmware (the assembler builds one file); else null.
 */
export function nodePic24Assembly(node, files) {
  const mine = files.filter(f => relInNode(f, node.id) != null && !/^build\//.test(relInNode(f, node.id)));
  if (mine.some(f => C.test(f))) return null;
  const sources = mine.filter(f => ASM.test(f)).sort();
  if (!sources.length) return null;
  const base = f => f.split('/').pop().replace(/\.\w+$/, '');
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  const main = sources.find(f => fw && base(f) === base(fw)) || (sources.length === 1 ? sources[0] : null);
  if (!main) return { error: `${node.id}: ${sources.length} assembly files in its folder ${node.id}/ (${sources.join(', ')}): Silinx's assembler builds one, the one named as the node's firmware (its .hex)` };
  return { main, hex: fw || `${node.id}/${base(main)}.hex`, sources };
}

/**
 * The node's .s / .asm (`prog`: nodePic24Assembly's, its text `text`) assembled and linked: { ok, hex (its Intel HEX, or
 * null), words (the program words it holds), lines (the console's: what it does, its ERROR and WARNING lines by file and
 * line, the firmware made), errors, warnings (their counts), error (why it failed) }. A program that leaves the watchdog on
 * (no `config __FWDT, FWDTEN_OFF`) is warned: its erased word enables it, and it resets a program that does not clear it.
 */
export function assemblePic24Node(node, prog, text) {
  const r = assembleProgram(text, { file: prog.main });
  const warnings = r.warnings.map(w => `WARNING: ${asmMessage(w)}`);
  if (!r.errors.length && !(CONFIG_WORDS.FWDT in r.config)) warnings.push(`WARNING: ${prog.main}: the watchdog is on (its configuration word erased): it resets a program that does not clear it (config __FWDT, FWDTEN_OFF turns it off)`);
  const lines = [`System node ${node.id}: its program ${prog.main} for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24's assembler.`,
    ...r.errors.map(e => `ERROR: ${asmMessage(e)}`), ...warnings];
  const counts = `${r.errors.length} error(s), ${warnings.length} warning(s)`;
  if (r.errors.length) return { ok: false, hex: null, words: 0, lines, errors: r.errors.length, warnings: warnings.length, error: `${node.id}: its program did not assemble (${counts})` };
  const words = parseHex(r.hex).words;
  lines.push(`System node ${node.id}: its firmware ${prog.hex}, ${words} program word(s).`);
  return { ok: true, hex: r.hex, words, lines, errors: 0, warnings: warnings.length };
}
