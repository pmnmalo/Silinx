#!/usr/bin/env node
// What the page loads at start-up (#5093): the static import closure of web/js/app.js (the modules the local server
// sends before the page runs, their source's bytes) and, in an esbuild bundle split at its dynamic imports, the eager
// part (the entry and the chunks it imports statically), minified and gzipped. test/boot-size.test.js holds it under a
// budget; `node scripts/boot-size.mjs` prints it, `--why <file>` the static chain from app.js to a module, `--top N`
// the largest eager modules.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = 'web/js/app.js';

// the page's import map, so the bare names resolve as the server serves them (web/index.html)
function importMap() {
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  return m ? JSON.parse(m[1]).imports : {};
}

const plugin = map => ({
  name: 'silinx-boot-size',
  setup(b) {
    b.onResolve({ filter: /^\/(core|packages)\// }, a => ({ path: path.join(ROOT, a.path) }));
    b.onResolve({ filter: /^\/vendor\/npm\// }, a => ({ path: path.join(ROOT, 'node_modules', a.path.slice('/vendor/npm/'.length)) }));
    b.onResolve({ filter: /^[^./]/ }, a => (map[a.path] ? { path: path.join(ROOT, 'node_modules', map[a.path].slice('/vendor/npm/'.length)) } : undefined));
    // (the standalone's bundled examples: a stand-in, they are data the page never imports from the server)
    b.onResolve({ filter: /^silinx-examples$/ }, a => ({ path: a.path, namespace: 'virtual' }));
    b.onLoad({ filter: /.*/, namespace: 'virtual' }, () => ({ contents: 'export default {};', loader: 'js' }));
  },
});

// the measure: { modules, sourceBytes, eagerBytes, eagerGzip, totalBytes, chunks, eagerChunks, graph }
export async function bootSize() {
  const esbuild = await import('esbuild');
  const res = await esbuild.build({
    entryPoints: [path.join(ROOT, ENTRY)], absWorkingDir: ROOT,
    bundle: true, format: 'esm', splitting: true, minify: true, write: false, outdir: path.join(ROOT, '.boot-size'),
    target: 'es2022', metafile: true, logLevel: 'silent', plugins: [plugin(importMap())],
    define: { __SILINX_BUILD__: 'null', __SILINX_SITE_RELAYS__: '[]' },
    loader: { '.wasm': 'empty', '.png': 'empty', '.svg': 'empty' },
  });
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
  // the eager chunks: the entry's output and what it imports statically
  // (the metafile's paths are POSIX ones, on Windows too)
  const texts = new Map(res.outputFiles.map(o => [path.relative(ROOT, o.path).split(path.sep).join('/'), o.contents]));
  const entryOut = Object.keys(outputs).find(o => outputs[o].entryPoint === ENTRY);
  const eager = new Set([entryOut]);
  for (const queue = [entryOut]; queue.length;) {
    for (const imp of outputs[queue.shift()].imports) {
      if (imp.kind === 'import-statement' && !eager.has(imp.path)) { eager.add(imp.path); queue.push(imp.path); }
    }
  }
  const js = Object.keys(outputs).filter(o => o.endsWith('.js'));
  const eagerBuf = Buffer.concat([...eager].map(o => Buffer.from(texts.get(o))));
  // the eager bytes per source module (what the eager chunks hold of each)
  const perModule = new Map();
  for (const o of eager) for (const [f, v] of Object.entries(outputs[o].inputs)) perModule.set(f, (perModule.get(f) || 0) + v.bytesInOutput);
  return {
    modules: seen.size, sourceBytes,
    eagerBytes: eagerBuf.length, eagerGzip: zlib.gzipSync(eagerBuf).length,
    totalBytes: js.reduce((s, o) => s + outputs[o].bytes, 0),
    chunks: js.length, eagerChunks: eager.size, graph, perModule, metafile: res.metafile,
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
