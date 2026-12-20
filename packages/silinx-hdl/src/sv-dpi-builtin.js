// Silinx - the C functions the simulator gives itself (#9140): those of Accellera's UVM library (IEEE 1800.2-2020), its
// dpi/ folder's C that its command line and its regular expressions declare as DPI-C functions, run as UVM's C runs them,
// so that a test bench needs no C of its own for them. An imported function of one of these names is run here, not by
// the project's C (sv-dpi.js's evalDpi): BUILTIN[c name](sim, args) -> { value, outs }, as the DPI's call returns (an
// output argument's value in outs, at its argument's place).
//   - the command line (dpi/uvm_svcmd_dpi.c): uvm_dpi_get_next_arg_c(init), the run's plusargs one by one, each with its
//     + (init 1: from the first; '' after the last), read by uvm_cmdline_processor; the tool's name and version;
//   - regular expressions (dpi/uvm_regex.cc): uvm_re_compexecfree(re, str, deglob, output exec_ret), POSIX's extended
//     ones as JavaScript's RegExp reads them (exec_ret 0 when str matches, REG_NOMATCH when not; the result 0 when re
//     is wrong, its message uvm_re_buffer()'s); uvm_re_deglobbed(glob, with_brackets), a glob made a regular expression
//     (* and + any characters, ? one, the rest itself; within ^…$; /…/ already one). The ones that keep a compiled
//     expression in a chandle (uvm_re_comp, uvm_re_exec, uvm_re_free) are not given: UVM calls them only with its cache
//     of expressions, UVM_ENABLE_RE_MATCH_CACHE.

const MAX = 2048, NOMATCH = 1;   // (UVM_REGEX_MAX_LENGTH; regex.h's REG_NOMATCH)
const BRACKET = '/', ESCAPED = new Set(['.', '[', ']', '(', ')']);
// (POSIX's character classes, which JavaScript's brackets do not read)
const CLASSES = { __proto__: null, alpha: 'A-Za-z', digit: '0-9', alnum: 'A-Za-z0-9', upper: 'A-Z', lower: 'a-z', xdigit: '0-9A-Fa-f', space: ' \\t\\n\\r\\f\\v', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', word: 'A-Za-z0-9_' };

/** A POSIX extended regular expression as JavaScript's: its bracket expressions rewritten (a ] first, and [ and \ in
 * them, themselves; [:class:] its characters), the rest as it is (the same syntax). */
function posixToJs(re) {
  let out = '';
  for (let i = 0; i < re.length; i++) {
    const c = re[i];
    if (c === '\\') { out += c + (re[++i] ?? ''); continue; }
    if (c !== '[') { out += c; continue; }
    let j = i + 1, set = '[';
    if (re[j] === '^') { set += '^'; j++; }
    if (re[j] === ']') { set += '\\]'; j++; }
    for (; j < re.length && re[j] !== ']'; j++) {
      const m = re.slice(j).match(/^\[:(\w+):\]/);
      if (m && CLASSES[m[1]]) { set += CLASSES[m[1]]; j += m[0].length - 1; } else set += re[j] === '[' || re[j] === '\\' ? `\\${re[j]}` : re[j];
    }
    if (j >= re.length) throw new SyntaxError('brackets ([ ]) imbalance');
    out += `${set}]`;
    i = j;
  }
  return out;
}

/** uvm_re_deglobbed's text (null: too long, the message in the run's buffer). */
function deglobbed(sim, glob, brackets) {
  if (!glob.length || glob === BRACKET) return brackets ? '/^$/' : '^$';
  if (glob.length > 1 && glob[0] === BRACKET && glob.at(-1) === BRACKET) {
    if (glob.length > MAX) { sim.uvmReBuffer = `uvm_glob_to_re() glob exceeds max length (${MAX})`; return null; }
    return brackets ? glob : glob.slice(1, -1);
  }
  let re = glob[0] === '^' ? '' : '^';
  for (const c of glob) re += c === '*' || c === '+' ? `.${c}` : ESCAPED.has(c) ? `\\${c}` : c === '?' ? '.' : c;
  if (!re.endsWith('$')) re += '$';
  if (re.length + (brackets ? 2 : 0) > MAX) { sim.uvmReBuffer = `uvm_glob_to_re glob expansion exceeds max length (${MAX})`; return null; }
  return brackets ? `/${re}/` : re;
}

/** uvm_re_comp's expression, as a RegExp (null: wrong, the message in the run's buffer). */
function compiled(sim, re, deglob) {
  let text = re;
  if (deglob) text = deglobbed(sim, re, false);
  else if (re.length > MAX) { sim.uvmReBuffer = `uvm_re_comp() re exceeds max length (${MAX})`; return null; }
  else if (re.length > 1 && re[0] === BRACKET && re.at(-1) === BRACKET) text = re.slice(1, -1);
  if (text == null) return null;
  try { return new RegExp(posixToJs(text)); } catch (e) { sim.uvmReBuffer = e.message; return null; }
}

export const BUILTIN = {
  __proto__: null,
  uvm_dpi_get_next_arg_c: (sim, [init]) => {
    if (Number(init) === 1) sim.uvmNextArg = 0;
    const args = sim.opts.plusargs || [], k = sim.uvmNextArg ?? 0;
    sim.uvmNextArg = k + 1;
    return { value: k < args.length ? `+${args[k]}` : '' };
  },
  uvm_dpi_get_tool_name_c: () => ({ value: 'Silinx' }),
  uvm_dpi_get_tool_version_c: sim => ({ value: sim.opts.toolVersion || '?' }),
  uvm_re_buffer: sim => ({ value: sim.uvmReBuffer ?? '' }),
  uvm_re_deglobbed: (sim, [glob, brackets]) => ({ value: deglobbed(sim, glob, Number(brackets) !== 0) ?? '' }),
  uvm_re_compexecfree: (sim, [re, str, deglob]) => {
    const rx = compiled(sim, re, Number(deglob) !== 0);
    return { value: rx ? 1n : 0n, outs: [null, null, null, rx && rx.test(str) ? 0n : BigInt(NOMATCH)] };
  },
};
