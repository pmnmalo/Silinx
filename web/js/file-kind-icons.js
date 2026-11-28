// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project file's icon and tip by its kind (#6125, #6126): the Design pane's row of a file of its own (a System node's
// sources and firmware, a Zynq PS's program's files, an FPGA's constraints and memory images) and its document's tab, as
// an HDL file's VHD / V and a constraints file's UCF: a C source's C, a header's H, an assembly's ASM, a Python program's PY,
// a firmware's HEX… Its tip the kind's name, New Source's where it has one (web/js/i18n.js translates them).
import { isConstraintsFile, hdlLangOf } from '../../core/file-kinds.js';   // (relative, as api-local.js's: the unit tests load it too, test/tasks.test.js, #6145)

// [the file's name's end, its icon, its tip] (the first that matches)
const KINDS = [
  [/\.ino$/i, 'srcIno', 'Arduino Sketch'],
  [/\.c$/i, 'srcC', 'C Source'],
  [/\.(cc|cpp|cxx)$/i, 'srcCpp', 'C++ Source'],
  [/\.(h|hh|hpp)$/i, 'srcH', 'C Header'],
  [/\.(s|asm)$/i, 'srcAsm', 'Assembly'],
  [/\.ld$/i, 'srcLd', 'Linker Script'],
  [/\.py$/i, 'srcPy', 'Python Program'],
  [/\.hex$/i, 'srcHex', 'Firmware (Intel HEX)'],
  [/\.mem$/i, 'srcMem', 'Memory Initialization File (.mem)'],
  [/\.toml$/i, 'srcData', 'Settings File'],
  [/\.(txt|csv|json)$/i, 'srcData', 'Data File'],
];

/** A file's kind by its path: { icon (web/js/icons.js), tip }; an HDL file's its language's, a constraints file's UCF,
 *  another the plain file's. `memory`: a .hex the FPGA's memory image (its flow's, $readmemh), not a firmware. */
export function fileKind(path, { memory = false } = {}) {
  const p = String(path ?? '');
  const lang = hdlLangOf(p);
  if (lang) return { icon: lang, tip: lang === 'vhdl' ? 'VHDL' : 'Verilog' };
  if (isConstraintsFile(p)) return { icon: 'ucf', tip: 'Implementation Constraints File' };
  if (memory && /\.hex$/i.test(p)) return { icon: 'srcHex', tip: 'Memory Image' };
  const k = KINDS.find(([re]) => re.test(p));
  return k ? { icon: k[1], tip: k[2] } : { icon: 'file', tip: 'File' };
}
