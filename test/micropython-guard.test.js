// An ESP32 node's MicroPython kept from the JavaScript it runs in (#6323, core/micropython-guard.js): the table of the
// JavaScript values MicroPython hands its program keeps only a node's bridge's, any other replaced by DENIED; the map
// finds only the bridge's again. On a table of its own (the guard's rules), then on MicroPython's npm build in this
// process: `import js` and every value reached from it, jsffi's, the bridge's functions' constructor, all DENIED,
// a call of one refused (DENIED_TEXT), the bridge unchangeable; the canary (the build's load went through the guard);
// fail closed (a build the guard does not see runs no program); the regression: without the guard, the same program
// reaches Node's process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { guardJsFfi, jsBridge, DENIED, DENIED_TEXT, guardedTables, assertGuarded, UNGUARDED_TEXT } from '../core/micropython-guard.js';
import { esp32JspiEngine } from '../core/esp32-engine.js';

const require = createRequire(import.meta.url);
const PKG = '@micropython/micropython-webassembly-pyscript';
const decode = b => new TextDecoder().decode(b);

test('#6323 the guard\'s table: only the bridge\'s values kept, any other DENIED, the one there before it too; its map finds only the bridge\'s; once per realm', () => {
  const g = {}, other = { secret: 1 }, bridge = jsBridge({ f: () => 1 });
  g.proxy_js_ref = [g, undefined, other];   // (a table MicroPython made before the guard: guarded too)
  guardJsFfi(g);
  guardJsFfi(g);   // (again: nothing)
  assert.deepEqual([g.proxy_js_ref[0] === DENIED, g.proxy_js_ref[1], g.proxy_js_ref[2] === DENIED, g.proxy_js_ref.length], [true, undefined, true, 3]);
  // (each load's proxy_js_init: a new table and map, guarded as they are put there)
  g.proxy_js_ref = [g, undefined];
  g.proxy_js_ref_map = new Map([[g, 0]]);
  g.proxy_js_ref[2] = other;
  g.proxy_js_ref[3] = bridge;
  g.proxy_js_ref[4] = bridge.f;
  g.proxy_js_ref[5] = () => process;
  assert.deepEqual(g.proxy_js_ref.map(v => v === DENIED ? 'DENIED' : v === bridge ? 'bridge' : v === bridge.f ? 'f' : v), ['DENIED', undefined, 'DENIED', 'bridge', 'f', 'DENIED']);
  g.proxy_js_ref[2] = undefined;   // (an entry freed)
  assert.equal(g.proxy_js_ref[2], undefined);
  const m = g.proxy_js_ref_map;
  m.set(other, 2); m.set(bridge, 3);
  assert.deepEqual([m.get(g), m.get(other), m.get(bridge), m.size], [undefined, undefined, 3, 1]);
  // (the bridge: called and read, never changed)
  bridge.f = 2; bridge.g = 3; delete bridge.f; bridge.f._ref = 7; Object.setPrototypeOf(bridge, { x: 1 });
  assert.deepEqual([bridge.f(), 'g' in bridge, '_ref' in bridge.f, bridge.x, Object.getPrototypeOf(bridge)], [1, false, false, undefined, null]);
  assert.throws(() => DENIED(), { message: DENIED_TEXT });
  assert.throws(() => new DENIED(), { message: DENIED_TEXT });
  assert.ok(Object.isFrozen(DENIED));
});

// a program's tries to reach JavaScript, each kept in `kept` (what it reached) or its error said
const PROBES = ['import js, jsffi, _silinx', 'kept = []', 'def probe(name, f):', '    try:', '        kept.append(f())', '        print(name, "kept")', '    except Exception as e:', '        print(name, type(e).__name__)',
  'probe("js", lambda: js)', 'probe("js.globalThis", lambda: js.globalThis)', 'probe("js.process", lambda: js.process)', 'probe("js.call", lambda: js.call)',
  'probe("constructor", lambda: _silinx.f.constructor)', 'probe("bridge constructor", lambda: _silinx.constructor)', 'probe("to_js", lambda: jsffi.to_js({"a": 1}))',
  'probe("to_js list", lambda: jsffi.to_js([1, 2]))', 'probe("no_such", lambda: _silinx.no_such)', 'probe("f", lambda: _silinx.f)', 'probe("f()", lambda: _silinx.f())',
  'probe("bytes", lambda: bytes.fromhex(_silinx.hex()))', ''].join('\n');

async function micropython() {
  const { loadMicroPython } = await import(pathToFileURL(require.resolve(PKG)).href);
  let out = '';
  const mp = await loadMicroPython({ url: require.resolve(`${PKG}/micropython-settrace.wasm`), linebuffer: false, stdout: b => { out += decode(b); }, stderr: b => { out += decode(b); } });
  return { mp, out: () => { const o = out; out = ''; return o; } };
}

test('#6323 regression: MicroPython\'s program reaches no JavaScript but its bridge (js, jsffi, constructors, errors: DENIED); calling one refused; the bridge unchangeable', async () => {
  guardJsFfi();
  const before = guardedTables();
  const { mp, out } = await micropython();
  // (the canary, #6323: this build's load put its table through the guard; else a MicroPython update escaped it)
  assert.equal(guardedTables(), before + 1, 'MicroPython\'s load did not put its proxy_js_ref through the guard');
  assert.equal(globalThis.proxy_js_ref[0], DENIED);
  assertGuarded(mp, before);
  const fns = { f: () => 1, hex: () => '00ff41', no_such: undefined };
  const bridge = jsBridge(fns);
  mp.registerJsModule('_silinx', bridge);
  mp.runPython(PROBES);
  assert.equal(out(), ['js kept', 'js.globalThis AttributeError', 'js.process AttributeError', 'js.call kept', 'constructor kept', 'bridge constructor AttributeError', 'to_js kept',
    'to_js list kept', 'no_such AttributeError', 'f kept', 'f() kept', 'bytes kept', ''].join('\n'));
  // (all the program holds of JavaScript: the bridge's values, DENIED in place of any other)
  const held = globalThis.proxy_js_ref.filter(v => v !== undefined);
  assert.ok(held.every(v => v === DENIED || v === bridge || v === bridge.f || v === bridge.hex), 'a JavaScript value the program holds is not its bridge\'s');
  assert.ok(held.includes(DENIED) && held.includes(bridge));
  mp.runPython('print(kept[-2], kept[-1])');
  assert.equal(out(), "1 b'\\x00\\xffA'\n");
  // (any of them called: the run ends with DENIED_TEXT; the next run as before)
  for (const call of ['_silinx.f.constructor("return process")()', 'jsffi.to_js({}).constructor("return process")', 'js.call(None)', 'kept[2]("return process")', 'new_ = kept[2].new']) {
    assert.throws(() => mp.runPython(`import js, jsffi, _silinx\n${call}\nnew_()`), { message: DENIED_TEXT }, call);
    mp.runPython('print(_silinx.f())');
    assert.equal(out(), '1\n', call);
  }
  // (the bridge: changed by the program, as before)
  mp.runPython('_silinx.f = 5\n_silinx.g = 6\ntry:\n    _silinx.f._ref = 2\nexcept Exception:\n    pass');
  mp.runPython('print(_silinx.f(), hasattr(_silinx, "g"))');
  assert.equal(out(), '1 False\n');
  // (an entry freed and taken by a bridge's value: a denied value reached again is DENIED, never that value)
  mp.runPython('import gc\nkept.clear()\ngc.collect()\nx = _silinx.hex\ny = js.globalThis if hasattr(js, "globalThis") else jsffi.to_js({})');
  mp.runPython('print(x())');
  assert.equal(out(), '00ff41\n');
  assert.throws(() => mp.runPython('y()'), { message: DENIED_TEXT });
});

test('#6323 regression: the same MicroPython, unguarded in a realm of its own, reaches Node\'s process (what the guard keeps it from)', async () => {
  const { Worker } = await import('node:worker_threads');
  const code = `import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { parentPort } from 'node:worker_threads';
    const require = createRequire(${JSON.stringify(import.meta.url)}); const PKG = ${JSON.stringify(PKG)};
    const { loadMicroPython } = await import(pathToFileURL(require.resolve(PKG)).href);
    let out = ''; const mp = await loadMicroPython({ url: require.resolve(PKG + '/micropython-settrace.wasm'), stdout: (l) => { out += l; }, stderr: () => {} });
    mp.runPython('import js\\nprint(js.process.pid)'); parentPort.postMessage(out);`;
  const w = new Worker(new URL(`data:text/javascript,${encodeURIComponent(code)}`));
  const pid = await new Promise((ok, fail) => { w.once('message', ok); w.once('error', fail); });
  await w.terminate();
  assert.equal(pid, String(process.pid));
});

test('#6323 fail closed: a MicroPython whose table the guard does not see (kept elsewhere, another name) runs no program, said', async () => {
  // (a build whose JavaScript keeps its table in a closure: its load puts nothing through the guard, its js reaches)
  const open = { runPython: () => 1, registerJsModule: () => {} };
  assert.throws(() => assertGuarded(open, guardedTables()), { message: UNGUARDED_TEXT });
  // (one whose load went through the guard but whose js still reaches: refused too)
  assert.throws(() => assertGuarded(open, guardedTables() - 1), { message: UNGUARDED_TEXT });
  await assert.rejects(esp32JspiEngine({ load: async () => ({ loadMicroPython: async () => open, url: 'x' }) }), { message: UNGUARDED_TEXT });
  // (the real build, in a realm whose guard is set on another object than the one its JavaScript uses)
  const { Worker } = await import('node:worker_threads');
  const code = `import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { parentPort } from 'node:worker_threads';
    const require = createRequire(${JSON.stringify(import.meta.url)}); const PKG = ${JSON.stringify(PKG)};
    const G = await import(${JSON.stringify(new URL('../core/micropython-guard.js', import.meta.url).href)});
    G.guardJsFfi({});
    const before = G.guardedTables();
    const { loadMicroPython } = await import(pathToFileURL(require.resolve(PKG)).href);
    const mp = await loadMicroPython({ url: require.resolve(PKG + '/micropython-settrace.wasm'), stdout: () => {}, stderr: () => {} });
    try { G.assertGuarded(mp, before); parentPort.postMessage('ran'); } catch (e) { parentPort.postMessage(e.message); }`;
  const w = new Worker(new URL(`data:text/javascript,${encodeURIComponent(code)}`));
  const said = await new Promise((ok, fail) => { w.once('message', ok); w.once('error', fail); });
  await w.terminate();
  assert.equal(said, UNGUARDED_TEXT);
});
