// Silinx - which files a PIC24 node's assembly program is (#5932; #6302: a module of its own, no assembler, for the System's
// build plan and the page's start, core/pic24-asm-device.js assembling it): the node's folder holds assembly (.s, .asm) and no
// C, so silinx-pic24's assembler builds it, no XC16 (core/xc16-compile.js, #5482).
import { relInNode, builtFirmwarePath, missingProgram } from './bench-layout.js';
import { XC16_DEVICES } from './xc16-compile.js';

const ASM = /\.(s|asm)$/i, C = /\.(c|S)$/;

/**
 * The node's assembly program: { main (its .s / .asm: the one named as its firmware, else the only one), hex (the .hex it
 * makes: its firmware when that is a .hex, else <id>/build/<name>.hex, #7787), sources (its assembly files) } when its folder has
 * assembly and no C (nor a .S, which XC16 preprocesses); { error } when it has several assembly files and none is named
 * by its firmware (the assembler builds one file); else null (a dsPIC33's always: XC16's assembler builds it, #11044).
 */
export function nodePic24Assembly(node, files) {
  if (XC16_DEVICES[node.board]?.asm === false) return null;
  const mine = files.filter(f => relInNode(f, node.id) != null && !/^build\//.test(relInNode(f, node.id)));
  if (mine.some(f => C.test(f))) return null;
  const sources = mine.filter(f => ASM.test(f)).sort();
  if (!sources.length) return null;
  const missing = missingProgram(node, sources);   // (the one set not there, #11753)
  if (missing) return { error: missing, missing: true };
  const base = f => f.split('/').pop().replace(/\.\w+$/, '');
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  const main = sources.find(f => fw && base(f) === base(fw)) || (sources.length === 1 ? sources[0] : null);
  if (!main) return { error: `${node.id}: ${sources.length} assembly files in its folder ${node.id}/ (${sources.join(', ')}): Silinx's assembler builds one, the one named as the device's firmware (its .hex)` };
  return { main, hex: fw || builtFirmwarePath(node.id, base(main)), sources };
}
