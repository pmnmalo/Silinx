// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Node's module hooks for the page's modules (web/js) imported in Node (#8931, scripts/board-io-points.mjs): their
// absolute imports, the server's paths (/core/…, /packages/…, /js/…), read from the repository. Import this module
// before the page's modules (as test/ui/core-hooks.js).
import module from 'node:module';

const ROOT = new URL('../', import.meta.url).href;
const map = (s) => (/^\/(core|packages)\//.test(s) ? ROOT + s.slice(1) : s.startsWith('/js/') ? `${ROOT}web${s}` : s);

if (typeof module.registerHooks === 'function') module.registerHooks({ resolve: (s, c, next) => next(map(s), c) });
else {
  // Node 22 before registerHooks: an asynchronous loader thread
  module.register(`data:text/javascript,${encodeURIComponent(`const R = ${JSON.stringify(ROOT)}; export async function resolve(s, c, n) { return n(/^\\/(core|packages)\\//.test(s) ? R + s.slice(1) : s.startsWith('/js/') ? R + 'web' + s : s, c); }`)}`);
}
