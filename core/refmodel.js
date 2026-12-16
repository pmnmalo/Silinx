// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A test bench's reference model at the transaction level (#8689, the verification roadmap's phase 2, #8659): a function
// in C (run by Silinx HLS's interpreter, core/c-interp.js) or in Python (MicroPython's WebAssembly port), called once per
// vector, in order (its state kept between the calls: C's statics, Python's globals), whose outputs are the vectors'
// expected values: the Test Bench Wizard's bench then compares the design's outputs with them (its scoreboard).
//
//   C:      void model(uint8_t op, uint8_t a, uint8_t b, uint8_t *y)  (the inputs by value, the outputs by pointer, each
//           named as its port; or one output as the value it returns)
//   Python: def model(t): return {'y': ...}  (t: the inputs by name, the values integers)
import { simulateC } from './c-interp.js';
import { micropythonFiles } from './py-check.js';
import { isIdent } from './ident.js';

const bitsOf = (v, w) => {
  const m = 1n << BigInt(w);
  return (((v % m) + m) % m).toString(2).padStart(w, '0');
};
// (a vector's input as an integer: its port's bits, signed ones in two's complement)
const valueOf = (bits, p) => {
  const v = BigInt(`0b${bits}`);
  return p.kind === 'signed' && bits[0] === '1' ? v - (1n << BigInt(p.width)) : v;
};
const fold = (s) => s.toLowerCase();

// the C model's parameters: [{ name, type, ptr }] and whether it returns a value, from its definition's header
function cSignature(source, fn) {
  // (a type a template's too: Silinx HLS's ap_uint<4>, #8696)
  const T = '[A-Za-z_][\\w:]*(?:\\s*<[^<>;{}()]*>)?';
  const m = new RegExp(`(?:^|[;}\\s])((?:${T}\\s+)*?${T})\\s*(\\*?)\\s*\\b${fn}\\s*\\(([^)]*)\\)\\s*\\{`).exec(source);
  if (!m) throw new Error(`model: no function '${fn}' defined in the C source`);
  const ret = `${m[1]}${m[2]}`.replace(/\b(static|inline|extern)\b/g, '').trim();
  const params = m[3].trim() === '' || m[3].trim() === 'void' ? [] : m[3].split(',').map((s) => {
    const q = /^(.*?)(\*?)\s*([A-Za-z_]\w*)\s*$/.exec(s.trim().replace(/\s*\*\s*/, ' * ').replace(/ \* /, ' *'));
    if (!q) throw new Error(`model: the parameter '${s.trim()}' of ${fn} is not one the model can take`);
    return { name: q[3], type: q[1].trim(), ptr: q[2] === '*' || /\*$/.test(q[1].trim()) };
  });
  return { params: params.map(p => ({ ...p, type: p.type.replace(/\*$/, '').trim() })), returns: ret !== 'void' };
}

async function cModel(source, fn, ins, outs, vectors, file) {
  const { params, returns } = cSignature(source, fn);
  const port = (n, list) => list.find(p => fold(p.name) === fold(n));
  const byIn = params.filter(p => !p.ptr), byOut = params.filter(p => p.ptr);
  for (const p of byIn) if (!port(p.name, ins)) throw new Error(`model: ${fn}'s parameter ${p.name} is no input of the module (${ins.map(q => q.name).join(', ') || 'none'})`);
  for (const p of byOut) if (!port(p.name, outs)) throw new Error(`model: ${fn}'s parameter *${p.name} is no output of the module (${outs.map(q => q.name).join(', ') || 'none'})`);
  const rest = outs.filter(o => !byOut.some(p => fold(p.name) === fold(o.name)));
  if (returns && rest.length !== 1) throw new Error(`model: ${fn} returns a value: it is the output of the module the parameters leave out, and they leave ${rest.length ? rest.map(o => o.name).join(', ') : 'none'}`);
  const retPort = returns ? rest[0] : null;
  const ENTRY = 'silinx_model_run';
  const lit = (v) => (v < 0n ? `(${v}LL)` : `${v}ULL`);
  const body = vectors.map(v => `  ${fn}(${params.map(p => (p.ptr ? `&silinx_${p.name}` : lit(valueOf(v.in[port(p.name, ins).name], port(p.name, ins))))).join(', ')});`);
  const harness = `${source}\n\n/* the vectors, one call each (Silinx's Test Bench Wizard, #8689) */\nint ${ENTRY}(void) {\n${byOut.map(p => `  ${p.type} silinx_${p.name} = 0;`).join('\n')}\n${body.join('\n')}\n  return 0;\n}\n`;
  const r = simulateC(harness, { file, entry: ENTRY, top: fn });
  const errors = (r.diagnostics || []).filter(d => d.severity === 'error');
  if (errors.length) throw new Error(`model: ${errors[0].file ?? file}:${errors[0].line ?? '?'}: ${errors[0].message}`);
  if (r.error) throw new Error(`model: ${typeof r.error === 'string' ? r.error : r.error.message ?? String(r.error)}`);
  if (r.calls.length !== vectors.length) throw new Error(`model: ${fn} was called ${r.calls.length} times for ${vectors.length} vectors`);
  return r.calls.map(c => {
    const exp = {};
    for (const p of byOut) { const o = port(p.name, outs); exp[o.name] = bitsOf(BigInt(c.ptrOut[p.name] ?? 0), o.width); }
    if (retPort) exp[retPort.name] = bitsOf(BigInt(c.ret ?? 0), retPort.width);
    return exp;
  });
}

// the Python model's run: MicroPython (a fresh one: a run's globals not the next's), the vectors' inputs as dicts, the
// outputs read back as JSON
const DRIVER = `
import json, sys, io
_silinx_res = []
_silinx_err = ''
_silinx_k = 0
try:
    for _silinx_t in json.loads(_silinx_in):
        _silinx_r = model(_silinx_t)
        _silinx_res.append(_silinx_r)
        _silinx_k += 1
except Exception as e:
    _silinx_b = io.StringIO()
    sys.print_exception(e, _silinx_b)
    _silinx_err = _silinx_b.getvalue()
_silinx_out = json.dumps(_silinx_res) if not _silinx_err else ''
`;

async function pythonModel(source, fn, ins, outs, vectors) {
  const { mjs, wasm } = micropythonFiles();
  const { loadMicroPython } = await import(/* @vite-ignore */ mjs);
  const printed = [];
  const mp = await loadMicroPython({ url: wasm, stdout: (s) => printed.push(s), stderr: (s) => printed.push(s) });
  const err = (e) => String(e?.message ?? e).trim().split('\n').filter(Boolean).at(-1);
  try { mp.runPython(source); } catch (e) { throw new Error(`model: ${err(e)}`); }
  if (!mp.globals.get(fn)) throw new Error(`model: no function '${fn}' defined in the Python source`);
  mp.globals.set('_silinx_in', JSON.stringify(vectors.map(v => Object.fromEntries(ins.map(p => [p.name, Number(valueOf(v.in[p.name], p))])))));
  mp.runPython(fn === 'model' ? DRIVER : DRIVER.replace('model(_silinx_t)', `${fn}(_silinx_t)`));
  const failed = mp.globals.get('_silinx_err');
  if (failed) throw new Error(`model: vector ${mp.globals.get('_silinx_k')}: ${failed.trim().split('\n').at(-1)}`);
  const res = JSON.parse(mp.globals.get('_silinx_out'));
  return res.map((r, k) => {
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error(`model: vector ${k}: ${fn} returned no dict of the outputs`);
    const exp = {};
    for (const o of outs) {
      const key = Object.keys(r).find(n => fold(n) === fold(o.name));
      if (key == null) throw new Error(`model: vector ${k}: no value of the output ${o.name}`);
      if (!Number.isInteger(r[key])) throw new Error(`model: vector ${k}: the output ${o.name} is not an integer (${JSON.stringify(r[key])})`);
      exp[o.name] = bitsOf(BigInt(r[key]), o.width);
    }
    return exp;
  });
}

/**
 * The vectors' expected outputs from a reference model: { language: 'c' | 'python', source, fn ('model' by default),
 * file (C's, for its messages), ins, outs (tbPorts' inputs and outputs, the clock and reset left out), vectors
 * ([{ in: { port: bits } }]), latency (cycles: vector k's outputs compared at vector k + latency's check, the first
 * latency ones unchecked) } -> [{ port: bits | null }] per vector; an Error with the model's message otherwise.
 */
export async function modelExpected({ language, source, fn = 'model', file = 'model.c', ins, outs, vectors, latency = 0 }) {
  if (!isIdent(fn)) throw new Error(`model: '${fn}' is not a function's name`);
  if (!(Number.isInteger(latency) && latency >= 0 && latency < vectors.length)) throw new Error(`model: the latency must be 0 to ${vectors.length - 1} cycles`);
  const exp = language === 'c' ? await cModel(source, fn, ins, outs, vectors, file)
    : language === 'python' ? await pythonModel(source, fn, ins, outs, vectors)
      : (() => { throw new Error(`model: a model in C or Python (${language})`); })();
  return vectors.map((_, k) => (k < latency ? Object.fromEntries(outs.map(o => [o.name, null])) : exp[k - latency]));
}
