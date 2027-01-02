// The text editor's languages' highlighting (#6407), each loaded when a file of its language is first opened (the editor
// itself is loaded with the first text file, #5093): C, C++ and the Arduino's sketches, Python and JSON by their Lezer
// grammars; Tcl (XDC, SDC, QSF), TOML, the ARM's assembly and Makefiles by CodeMirror's legacy modes; the AVR's and the
// PIC24's assembly, the other families' constraints (PCF, LPF, CST, CCF) and CSV by the small modes here. Their names,
// comments and indentation are core/editor-langs.js's.
//
//   await syntaxOf('python')   // the language's extension (cached); [] for a language with none (text)
//   syntaxNow('python')        // the same once loaded, else null
import { StreamLanguage } from '@codemirror/language';
import { EDITOR_LANGS } from '/core/editor-langs.js';

// a stream mode's comments, as Toggle Comment takes them
const commentsOf = (lang) => {
  const { line, block } = EDITOR_LANGS[lang];
  return line || block ? { commentTokens: { ...(line ? { line } : {}), ...(block ? { block: { open: block[0], close: block[1] } } : {}) } } : {};
};
const stream = (lang, mode) => StreamLanguage.define({ ...mode, name: lang, languageData: { ...mode.languageData, ...commentsOf(lang) } });

// ------------------------------------------------------------------ assembly
// One statement a line: a label (name:), its mnemonic (the statement's first word: a keyword), its operands (registers,
// numbers, names), ';' comments; a GNU assembler's .S its /* */ and // comments and its preprocessor's # lines too.
// (where # is a comment too, MIPS's: the preprocessor's own words alone, #12186)
const CPP_LINE = /^#\s*(include|define|undef|if|ifdef|ifndef|elif|else|endif|error|warning|pragma|line)\b/;
function asmMode({ registers, gnu = false, comment = ';' }) {
  return {
    startState: () => ({ block: false, op: false }),
    token(stream, st) {
      if (stream.sol()) st.op = false;
      if (st.block || (gnu && stream.match('/*'))) {
        st.block = !stream.skipTo('*/');
        if (st.block) stream.skipToEnd(); else stream.match('*/');
        return 'comment';
      }
      if (stream.eatSpace()) return null;
      if ((comment === ';' && stream.match(';')) || (gnu && stream.match('//'))) { stream.skipToEnd(); return 'comment'; }
      if (gnu && stream.sol() && stream.match(comment === '#' ? CPP_LINE : /^#\s*\w+/)) return 'meta';
      if (comment === '#' && stream.match(comment)) { stream.skipToEnd(); return 'comment'; }
      if (comment === '#' && stream.match(';')) { st.op = false; return null; }   // (MIPS's: the next statement)
      if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'(?:[^'\\]|\\.)'/)) return 'string';
      if (!st.op && stream.match(/^[A-Za-z_.$][\w.$]*:/)) return 'def';
      if (stream.match(/^\.[A-Za-z_]\w*/)) { st.op = true; return 'meta'; }
      if (comment === '#' && stream.match(registers)) return 'builtin';   // ($4: a register, not a number)
      if (stream.match(/^(0x[\da-f_]+|0b[01_]+|\$[\da-f]+|\d+(\.\d+)?)\b/i)) return 'number';
      if (stream.match(registers)) return 'builtin';
      if (stream.match(/^[A-Za-z_][\w.]*/)) { if (st.op) return null; st.op = true; return 'keyword'; }
      stream.next();
      return null;
    },
  };
}
const AVR_REGS = /^(r(3[01]|[12]?\d)|[XYZ][LH]?|SREG|SP[LH]?)\b/i;
const PIC24_REGS = /^(W(1[0-5]|\d)|WREG|SP|SR|PC)\b/i;
// (an MSP430's: R0..R15, PC, SP, SR, CG, #6648)
const MSP430_REGS = /^(R(1[0-5]|\d)|PC|SP|SR|CG)\b/i;
// (a PIC32's: $0..$31 and their o32 names, #12186)
const MIPS_REGS = /^\$(zero|at|v[01]|a[0-3]|t\d|s[0-8]|k[01]|gp|sp|fp|ra|[12]?\d|3[01])\b/;

// ------------------------------------------------------------------ constraints
// A line's command (its keywords), its options (-name) and properties (NAME=), its strings, numbers and comments.
function constraintsMode({ keywords, comment }) {
  return {
    token(stream) {
      if (stream.eatSpace()) return null;
      if (stream.match(comment) || (comment === '//' && stream.match('#'))) { stream.skipToEnd(); return 'comment'; }
      if (stream.match(/^"[^"]*"?/)) return 'string';
      if (stream.match(/^-[A-Za-z_][\w-]*/)) return 'builtin';
      if (stream.match(/^\d+(\.\d+)?\b/)) return 'number';
      if (stream.match(/^[A-Za-z_][\w]*(?=\s*=)/)) return 'builtin';
      const w = stream.match(/^[A-Za-z_][\w]*/);
      if (w) return keywords.test(w[0]) ? 'keyword' : null;
      stream.next();
      return null;
    },
  };
}
const words = (s) => new RegExp(`^(${s.trim().split(/\s+/).join('|')})$`, 'i');
const CONSTRAINTS = {
  pcf: { comment: '#', keywords: words('set_io set_frequency') },   // (nextpnr-ice40's)
  lpf: { comment: '#', keywords: words('LOCATE COMP SITE IOBUF PORT FREQUENCY BLOCK SYSCONFIG MULTICYCLE MAXDELAY NET USE PRIMARY') },   // (nextpnr-ecp5's)
  cst: { comment: '//', keywords: words('IO_LOC IO_PORT INS_LOC') },   // (Gowin's)
  ccf: { comment: '#', keywords: words('NET Pin_in Pin_out Pin_inout Pin_triout') },   // (GateMate's)
};

// a CSV's fields: quoted strings, numbers, its separators
const csvMode = {
  token(stream) {
    if (stream.match(/^"(?:[^"]|"")*"?/)) return 'string';
    if (stream.match(/^[,;\t]/)) return 'meta';
    if (stream.match(/^-?\d+(\.\d+)?(?=[,;\t]|$)/)) return 'number';
    stream.next();
    return null;
  },
};

// ------------------------------------------------------------------ the languages
// (each import named as it is, for the standalone build's bundle)
const tcl = async (lang) => stream(lang, (await import('@codemirror/legacy-modes/mode/tcl')).tcl);
const LOADERS = {
  c: async () => (await import('@codemirror/lang-cpp')).cpp(),
  cpp: async () => (await import('@codemirror/lang-cpp')).cpp(),
  arduino: async () => (await import('@codemirror/lang-cpp')).cpp(),
  python: async () => (await import('@codemirror/lang-python')).python(),
  json: async () => (await import('@codemirror/lang-json')).json(),
  xdc: () => tcl('xdc'), sdc: () => tcl('sdc'), qsf: () => tcl('qsf'), pdc: () => tcl('pdc'),
  toml: async () => stream('toml', (await import('@codemirror/legacy-modes/mode/toml')).toml),
  makefile: async () => stream('makefile', (await import('@codemirror/legacy-modes/mode/shell')).shell),
  'asm-arm': async () => stream('asm-arm', (await import('@codemirror/legacy-modes/mode/gas')).gasArm),
  'asm-avr': async () => stream('asm-avr', asmMode({ registers: AVR_REGS })),
  'asm-avr-gnu': async () => stream('asm-avr-gnu', asmMode({ registers: AVR_REGS, gnu: true })),
  'asm-pic24': async () => stream('asm-pic24', asmMode({ registers: PIC24_REGS })),
  'asm-msp430': async () => stream('asm-msp430', asmMode({ registers: MSP430_REGS, gnu: true })),
  'asm-mips': async () => stream('asm-mips', asmMode({ registers: MIPS_REGS, gnu: true, comment: '#' })),
  ...Object.fromEntries(Object.entries(CONSTRAINTS).map(([k, m]) => [k, async () => stream(k, constraintsMode(m))])),
  csv: async () => stream('csv', csvMode),
};
const loading = new Map(), ready = new Map();

/** Whether `lang` has a highlighting here (else editor.js's own, VHDL's, Verilog's, UCF's, or none). */
export const hasSyntax = (lang) => Object.hasOwn(LOADERS, lang);
/** The language `lang`'s highlighting (a CodeMirror extension, loaded once); [] for a language with none here. */
export function syntaxOf(lang) {
  if (!hasSyntax(lang)) return Promise.resolve([]);
  if (!loading.has(lang)) loading.set(lang, LOADERS[lang]().then((ext) => { ready.set(lang, ext); return ext; }));
  return loading.get(lang);
}
/** The language `lang`'s highlighting once loaded (syntaxOf's), else null. */
export const syntaxNow = (lang) => ready.get(lang) ?? null;
