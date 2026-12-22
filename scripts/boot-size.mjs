#!/usr/bin/env node
// What the page loads at start-up (#5093): the static import closure of web/js/app.js (the modules the local server
// sends before the page runs, their source's bytes) and its eager part: that closure in one esbuild bundle, its dynamic
// imports left out, minified and gzipped (#8443: the eager chunks of a split bundle, which it measured before, vary by a
// few bytes from one build to another, esbuild's chunks renaming their clashing names in a race); the bundle split at its
// dynamic imports counts the chunks and the whole. test/boot-size.test.js holds it under a budget; `node scripts/boot-size.mjs` prints it, `--why <file>` the static chain from app.js to a module, `--top N`
// the largest eager modules.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = 'web/js/app.js';

// the page's import map, so the bare names resolve as the server serves them (web/index.html)
function importMap(root) {
  const html = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  return m ? JSON.parse(m[1]).imports : {};
}

// a module by its real path (#6396: a node_modules that is a symlink, another checkout's install, gave the page's mapped
// names a path through the link and a package's own bare imports, esbuild's, the real one: lib0 counted twice)
const real = p => { try { return fs.realpathSync(p); } catch { return p; } };

const plugin = (map, root, { lazyOut = false } = {}) => ({
  name: 'silinx-boot-size',
  setup(b) {
    // (the eager bundle's: what is loaded on first use, a dynamic import, left out)
    if (lazyOut) b.onResolve({ filter: /.*/ }, a => (a.kind === 'dynamic-import' ? { path: a.path, external: true } : undefined));
    b.onResolve({ filter: /^\/(core|packages)\// }, a => ({ path: real(path.join(root, a.path)) }));
    b.onResolve({ filter: /^\/vendor\/npm\// }, a => ({ path: real(path.join(root, 'node_modules', a.path.slice('/vendor/npm/'.length))) }));
    b.onResolve({ filter: /^[^./]/ }, a => (map[a.path] ? { path: real(path.join(root, 'node_modules', map[a.path].slice('/vendor/npm/'.length))) } : undefined));
    // (the standalone's bundled examples: a stand-in, they are data the page never imports from the server)
    b.onResolve({ filter: /^silinx-examples$/ }, a => ({ path: a.path, namespace: 'virtual' }));
    b.onLoad({ filter: /.*/, namespace: 'virtual' }, () => ({ contents: 'export default {};', loader: 'js' }));
  },
});

// the esbuild options of both bundles
const options = (root, lazyOut) => ({
  entryPoints: [path.join(root, ENTRY)], absWorkingDir: root,
  bundle: true, format: 'esm', minify: true, write: false, outdir: path.join(root, '.boot-size'),
  target: 'es2022', metafile: true, logLevel: 'silent', plugins: [plugin(importMap(root), root, { lazyOut })],
  define: { __SILINX_BUILD__: 'null', __SILINX_SITE_RELAYS__: '[]' },
  loader: { '.wasm': 'empty', '.png': 'empty', '.svg': 'empty' },
});

/** The eager part (#8443): the entry's static closure in one bundle, its dynamic imports left out, its bytes the same
 *  on every build: { eagerBytes, eagerGzip, perModule } (the bytes each source module takes in it). */
export async function eagerSize({ root = ROOT } = {}) {
  const esbuild = await import('esbuild');
  root = real(root);
  const res = await esbuild.build({ ...options(root, true), splitting: false, treeShaking: false });
  const out = res.outputFiles.find(o => o.path.endsWith('.js'));
  const meta = Object.values(res.metafile.outputs).find(o => o.entryPoint);
  const buf = Buffer.from(out.contents);
  return {
    eagerBytes: buf.length, eagerGzip: zlib.gzipSync(buf).length,
    perModule: new Map(Object.entries(meta.inputs).map(([f, v]) => [f, v.bytesInOutput])),
  };
}

/** The scripts index.html loads by itself, besides the app's module (#9577: ELK was one, 1.6 MB of every start that the
 *  measure of the modules did not see): [{ src, bytes }]. */
export function pageScripts({ root = ROOT } = {}) {
  const html = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  return [...html.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)].map(m => m[1]).filter(src => `web${src}` !== ENTRY).map(src => {
    const file = src.startsWith('/vendor/elk/') ? `node_modules/elkjs/lib/${src.slice('/vendor/elk/'.length)}` : src.startsWith('/vendor/npm/') ? `node_modules/${src.slice('/vendor/npm/'.length)}`
      : /^\/(core|packages)\//.test(src) ? src.slice(1) : `web${src}`;
    return { src, bytes: fs.statSync(path.join(root, file)).size };
  });
}

// the measure: { modules, sourceBytes, eagerBytes, eagerGzip, totalBytes, chunks, eagerChunks, graph }; root: the
// repository's (a test's tree of its own, #6396)
export async function bootSize({ root = ROOT } = {}) {
  const esbuild = await import('esbuild');
  root = real(root);
  const [res, eager] = await Promise.all([esbuild.build({ ...options(root, false), splitting: true }), eagerSize({ root })]);
  const { inputs, outputs } = res.metafile;
  // the source modules reached from the entry by static imports
  const graph = new Map();
  const seen = new Set([ENTRY]);
  for (const queue = [ENTRY]; queue.length;) {
    const f = queue.shift();
    for (const imp of inputs[f]?.imports || []) {
      if (imp.kind !== 'import-statement' || imp.external) continue;
      if (!seen.has(imp.path)) { seen.add(imp.path); graph.set(imp.path, f); queue.push(imp.path); }
    }
  }
  const sourceBytes = [...seen].reduce((s, f) => s + (inputs[f]?.bytes || 0), 0);
  // the eager chunks of the split bundle (counted): the entry's output and what it imports statically
  const entryOut = Object.keys(outputs).find(o => outputs[o].entryPoint === ENTRY);
  const chunks = new Set([entryOut]);
  for (const queue = [entryOut]; queue.length;) {
    for (const imp of outputs[queue.shift()].imports) {
      if (imp.kind === 'import-statement' && !chunks.has(imp.path)) { chunks.add(imp.path); queue.push(imp.path); }
    }
  }
  const js = Object.keys(outputs).filter(o => o.endsWith('.js'));
  return {
    modules: seen.size, sourceBytes, ...eager,
    totalBytes: js.reduce((s, o) => s + outputs[o].bytes, 0),
    chunks: js.length, eagerChunks: chunks.size, scripts: pageScripts({ root }), graph, metafile: res.metafile,
  };
}

// the static chain from the entry to a module
export function why(graph, file) {
  const chain = [file];
  while (graph.has(chain[0])) chain.unshift(graph.get(chain[0]));
  return chain[0] === ENTRY ? chain : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const kib = n => `${(n / 1024).toFixed(0)} KiB`;
  const r = await bootSize();
  console.log(`static closure of ${ENTRY}: ${r.modules} modules, ${kib(r.sourceBytes)} of source`);
  console.log(`eager bundle: ${kib(r.eagerBytes)} minified, ${kib(r.eagerGzip)} gzip (${r.eagerChunks} of ${r.chunks} chunks); whole bundle ${kib(r.totalBytes)}`);
  for (const s of r.scripts) console.log(`index.html's own script: ${kib(s.bytes)}  ${s.src}`);
  const w = process.argv.indexOf('--why');
  if (w > 0) {
    const target = path.relative(ROOT, path.resolve(process.argv[w + 1])).split(path.sep).join('/');
    console.log(why(r.graph, target)?.join('\n  → ') || `${target}: not in the static closure`);
  }
  const t = process.argv.indexOf('--top');
  if (t > 0) {
    const top = [...r.perModule].sort((a, b) => b[1] - a[1]).slice(0, +process.argv[t + 1] || 20);
    for (const [f, n] of top) console.log(`${kib(n).padStart(9)}  ${f}`);
  }
}
