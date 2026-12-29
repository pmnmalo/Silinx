// Silinx - an HDL source translated to the other language (#2693): the Design pane's read-only view of a VHDL source in
// the Verilog of a Verilog project, and of a Verilog source in the VHDL of a VHDL project. Each of the file's modules is
// translated from the parser's IR (core/translate-to-verilog.js, core/translate-to-vhdl.js); what has no translation is
// said, with its line, and nothing of that file is shown translated. The comments are not carried over (the IR has
// none). Isomorphic ES module: no DOM and no Node APIs.
//
//   translateSource(text, { path, to, sources }) -> { ok, text, lang, errors: [{ line, message }] }
//     to: 'vhdl' | 'verilog'; sources: the project's other HDL sources ([{ path, text }]: a VHDL file's packages, a
//     Verilog module's ports for an instance connected by position).
import { moduleToVerilog } from './translate-to-verilog.js';
import { moduleToVhdl } from './translate-to-vhdl.js';
import { namesOf } from './translate-names.js';
import { translateWith } from './translate-source.js';

export { translatedPath, translationLang } from './translate-source.js';

export const translateSource = (text, options) => translateWith({ verilog: moduleToVerilog, vhdl: moduleToVhdl, namesOf }, text, options);
