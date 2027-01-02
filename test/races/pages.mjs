// The pages of the random search of live sharing's races: each participant's page is an instance of its own of the page's real
// modules (REAL: the sharing, the following, the documents, their saves, the project read again, the renames), its document, storage and
// events its own; core/ is shared, as the same code served to every page. What only draws (the menus, the Design pane, the editors'
// canvases) is a stand-in: every name the real module exports, a function that does nothing, or what `over` gives.
// A text editor is CodeMirror's state with its history and extensions as web/js/editor.js has it, with no view
// (test/races/view.mjs).
import './env.mjs';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { busy } from './env.mjs';
import { memStorage } from '../fixtures/mem-storage.js';

const root = new URL('../../', import.meta.url);
const REAL = new Set(['collab-share', 'collab-follow', 'collab-follow-api', 'collab-bind', 'collab-drawing', 'collab-editor', 'collab-state', 'collab-versions', 'collab-resume',
  'collab-log', 'collab-leave', 'state-files', 'state-docs', 'state-design', 'state-proc', 'state-run', 'state-panes', 'state-sync', 'state-c', 'prefs', 'project-watch', 'docs-written', 'documents',
  'page-store', 'text-doc', 'drawings', 'project', 'rename', 'history', 'history-shared', 'fsm-history', 'history-whole'].map(n => `${n}.js`));
// the names a page has that Node has not, or that are each page's own
const GLOBALS = ['document', 'window', 'location', 'history', 'localStorage', 'sessionStorage', 'navigator', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'performance'];

const pages = globalThis.__racePages = new Map();
/** The name of the module at a page's URL: the URL's own last part, the same on every system (a path's separator is not, #12038). */
export const moduleOf = url => url.replace(/[?#].*$/, '').split('/').pop();
const pageOf = url => /[?&]page=(\d+)/.exec(url ?? '')?.[1] ?? null;
const sources = new Map();
const sourceOf = name => { if (!sources.has(name)) sources.set(name, readFileSync(new URL(`web/js/${name}`, root), 'utf8')); return sources.get(name); };

// the names a module exports, as its text has them
function exportsOf(name) {
  const src = sourceOf(name), out = new Set();
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([\w$]+)/gm)) out.add(m[1]);
  for (const m of src.matchAll(/^export\s+(?:const|let)\s+\{([^}]*)\}/gm)) for (const x of m[1].split(',')) if (x.trim()) out.add(x.split(':').pop().trim());
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const x of m[1].replace(/\/\/.*$/gm, '').split(',')) if (x.trim()) out.add(x.trim().split(/\s+as\s+/).pop());
  // (and what the real modules ask of it: a list of constants in one statement)
  for (const n of REAL) for (const m of sourceOf(n).matchAll(/^(?:import|export)\s*\{([^}]*)\}\s*from\s*'\.\/([\w-]+\.js)'/gm)) if (m[2] === name) for (const x of m[1].replace(/\/\/.*$/gm, '').split(',')) if (x.trim()) out.add(x.trim().split(/\s+as\s+/)[0]);
  return [...out];
}
// a real module's names of its own, not to be given twice
function ownNames(src) {
  const out = new Set();
  for (const m of src.matchAll(/^import\s*(?:[\w$]+\s*,?\s*)?\{([^}]*)\}\s*from/gm)) for (const x of m[1].replace(/\/\/.*$/gm, '').split(',')) if (x.trim()) out.add(x.trim().split(/\s+as\s+/).pop());
  for (const m of src.matchAll(/^(?:export\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([\w$]+)/gm)) out.add(m[1]);
  return out;
}

/** Scratch copies of the page's modules (their names -> their text), in place of the repository's: an old fault put back. */
export const patched = new Map();

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '@codemirror/view') return { url: new URL('view.mjs', import.meta.url).href, shortCircuit: true };
    const n = pageOf(ctx.parentURL);
    if (/^\/(core|packages)\//.test(spec)) return next(new URL(`..${spec}`, new URL('test/', root)).href, ctx);
    if (n === null || !/^\.\.?\//.test(spec)) return next(spec, ctx);
    const url = new URL(spec, ctx.parentURL);
    url.search = url.hash = '';
    if (!url.href.startsWith(new URL('web/js/', root).href)) return next(spec, ctx);
    return { url: `${url.href}?page=${n}`, shortCircuit: true, format: 'module' };
  },
  load(url, ctx, next) {
    busy.seen++;
    const n = pageOf(url);
    if (n === null) { const p = patched.size ? patched.get(url) : null; return p ? { format: 'module', shortCircuit: true, source: p } : next(url, ctx); }
    const name = moduleOf(url);
    if (REAL.has(name)) {
      const src = patched.get(name) ?? sourceOf(name), own = ownNames(src);
      return { format: 'module', shortCircuit: true, source: `const { ${GLOBALS.filter(g => !own.has(g)).join(', ')} } = globalThis.__racePages.get('${n}').window; ${src}` };
    }
    return { format: 'module', shortCircuit: true, source: `const P = globalThis.__racePages.get('${n}');\n${exportsOf(name).map(x => `const _${x} = P.standIn('${name}', '${x}'); export { _${x} as ${x} };`).join('\n')}` };
  },
});

/** What draws nothing: an element, or a function's answer, with whatever is asked of it. */
const blank = () => {
  const at = {};
  return new Proxy(function () {}, {
    get: (_t, k) => {
      if (k in at) return at[k];
      if (k === Symbol.iterator) return () => [][Symbol.iterator]();
      if (k === Symbol.toPrimitive) return () => '';
      if (k === 'then' || k === 'toJSON') return undefined;
      if (k === 'children') return [];
      if (k === 'isConnected') return true;
      return blank();
    },
    set: (_t, k, v) => { at[k] = v; return true; },
    has: () => true,
    apply: () => blank(),
  });
};
export { blank };

let count = 0;
/** A page opened at `href`: { n, window, over (module -> its names given), load(name) -> the real module's exports }. */
export function newPage({ href, storage = null, session = null, over = {} }) {
  const n = String(++count), events = new EventTarget(), doc = new EventTarget();
  const listeners = { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) };
  Object.assign(doc, { getElementById: () => blank(), querySelector: () => blank(), querySelectorAll: () => [], createElement: () => blank(), visibilityState: 'visible', body: blank() });
  const u = new URL(href);
  const window = { document: doc, location: { href, hash: u.hash, search: u.search, origin: u.origin, pathname: u.pathname, protocol: u.protocol, host: u.host, reload() { events.dispatchEvent(new Event('reload-asked')); } }, history: { replaceState() {}, pushState() {} }, localStorage: storage ?? memStorage(), sessionStorage: session ?? memStorage(), navigator: { onLine: true, userAgent: 'races' }, performance: { getEntriesByType: () => [{ type: 'reload' }], now: () => Date.now() }, ...listeners };
  window.window = window;
  const page = {
    n, window, over,
    standIn: (file, name) => (over[file] && name in over[file] ? over[file][name] : /^[A-Z][A-Z0-9_]+$/.test(name) ? '' : () => undefined),
    load: name => import(new URL(`web/js/${name}?page=${n}`, root).href),
    /** The page gone (closed, or loaded again): what of it still runs finds no page. */
    gone() { pages.delete(n); },
  };
  pages.set(n, page);
  return page;
}
