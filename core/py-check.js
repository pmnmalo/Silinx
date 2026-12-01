// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Python program's check (#6479): a MicroPython or CircuitPython program compiled by MicroPython's own compiler (its
// WebAssembly port, the @micropython/micropython-webassembly-pyscript package: compile(), nothing run), so that what it
// marks is what the board refuses. Its syntax error (MicroPython says the first) by line, MicroPython's message with a
// hint for a student's usual slips (a ':' missing at the end of a block's line, a block not indented, a string or a
// bracket not closed). The editor's live check, Check Syntax and the MCP server's check_syntax of the file. Isomorphic
// module: MicroPython loaded on first use, from the local server's /vendor/micropython-wasm in a page, from
// node_modules in Node.

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined' && !globalThis.WorkerGlobalScope;
const PAGE = '/vendor/micropython-wasm';   // (server/asset-routes.js)
let loading = null;

/** Where MicroPython's module and its WebAssembly are, from the module at `base` (this one's URL): in Node their
 *  file: URLs (Emscripten's loader reads a file: URL as such; a URL's pathname, /D:/a/…, is no file on Windows, #6773),
 *  in a page the local server's addresses. */
export function micropythonFiles(base = import.meta.url, node = isNode) {
  if (!node) return { mjs: `${PAGE}/micropython.mjs`, wasm: `${PAGE}/micropython.wasm` };
  const dir = new URL('../node_modules/@micropython/micropython-webassembly-pyscript/', base);
  return { mjs: new URL('micropython.mjs', dir).href, wasm: new URL('micropython.wasm', dir).href };
}

// MicroPython loaded once, its output kept quiet: its runPython and globals, or null (not here: the standalone page)
function micropython() {
  loading ??= (async () => {
    const { mjs, wasm } = micropythonFiles();
    const { loadMicroPython } = await import(/* @vite-ignore */ mjs);
    return loadMicroPython({ url: wasm, stdout: () => {}, stderr: () => {} });
  })().catch(() => null);
  return loading;
}

// compile() of the source, its exception as MicroPython prints it ('' when it compiles)
const COMPILE = `
import sys, io
_silinx_out = ''
try:
    compile(_silinx_src, _silinx_file, 'exec')
except Exception as e:
    _silinx_b = io.StringIO()
    sys.print_exception(e, _silinx_b)
    _silinx_out = _silinx_b.getvalue()
`;
const BLOCK = /^(if|elif|else|while|for|def|class|try|except|finally|with|async\s+def|async\s+for|async\s+with)\b/;
const code = (l) => l.replace(/#.*$/, '').trimEnd();   // (a line without its comment: a '#' in a string aside, enough for a hint)

/** A hint for MicroPython's message `message` at line `n` of `lines`: the usual slip there, or ''. */
export function pythonHint(message, lines, n) {
  if (!/^invalid syntax$/.test(message)) return '';
  const line = code(lines[n - 1] ?? '').trim();
  if (BLOCK.test(line) && !line.endsWith(':')) return 'a \':\' missing at the end of the line?';
  if ((line.match(/"/g) || []).length % 2 || (line.match(/'/g) || []).length % 2) return 'a string not closed?';
  // (a bracket opened on a line before and not closed: MicroPython stops at the line after)
  let open = 0;
  for (const l of lines.slice(0, n - 1)) for (const c of code(l)) open += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0;
  if (open > 0) return 'a bracket opened before this line not closed?';
  const before = lines.slice(0, n - 1).map(code).filter((l) => l.trim()).at(-1) ?? '';
  const indent = (l) => l.search(/\S/);
  if (before.endsWith(':') && indent(lines[n - 1] ?? '') <= indent(before)) return 'the block after the \':\' of the line before not indented?';
  return '';
}

/** The diagnostics of the Python program `text` (the file `file`): [{ file, line, col, message, severity }], its first
 *  syntax error as MicroPython's compiler says it (and its hint); null when MicroPython cannot be loaded here. */
export async function checkPython(text, file) {
  const mp = await micropython();
  if (!mp) return null;
  const src = String(text ?? '');
  mp.globals.set('_silinx_src', src);
  mp.globals.set('_silinx_file', file);
  mp.runPython(COMPILE);
  const out = String(mp.globals.get('_silinx_out') ?? '');
  if (!out) return [];
  const lines = src.split(/\r?\n/);
  const at = [...out.matchAll(/File "([^"]*)", line (\d+)/g)].filter((m) => m[1] === file).at(-1);
  const n = Math.min(Math.max(1, Number(at?.[2] ?? 1)), Math.max(1, lines.length));
  const [, kind = 'SyntaxError', what = 'invalid syntax'] = /\n(\w+Error): ([^\n]*)\s*$/.exec(out) ?? [];
  const hint = pythonHint(what, lines, n);
  return [{ file, line: n, col: 1 + Math.max(0, (lines[n - 1] ?? '').search(/\S/)), message: `${kind}: ${what}${hint ? ` (${hint})` : ''}`, severity: 'error' }];
}
