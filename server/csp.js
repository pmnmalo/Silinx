// The Content-Security-Policy of the Silinx pages, one policy for every edition (#487): the local
// server sends it as a header (server/server.js pageCsp), the static editions carry it in a <meta>
// (scripts/build-standalone.mjs: the single file and the GitHub Pages site; scripts/site-analytics.mjs
// adds the usage counter's script to it). Scripts only from the page's origin, the assets' site and the
// page's own inline scripts by their hashes: a script injected into a page cannot run.
import crypto from 'node:crypto';
import { TRACKERS } from '../core/collab-meet.js';

/** The meeting point's trackers, as the CSP's sources (a shared project the owner's page hosts, #3227). */
export const TRACKER_SOURCES = Object.freeze(TRACKERS.map(u => new URL(u).origin));

// an inline <script> (no src): its text, as the browser hashes it
const INLINE = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
/** The CSP hash source of a script's text ('sha256-…'). */
export const scriptHash = text => `'sha256-${crypto.createHash('sha256').update(text).digest('base64')}'`;
/** The hash sources of every inline script of a page. */
export const inlineScriptHashes = html => [...html.matchAll(INLINE)].map(m => scriptHash(m[1]));
// an inline <style> element: its text, as the browser hashes it (#6926)
const INLINE_STYLE = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
/** The hash sources of every inline style sheet of a page (#6926: style-src has no 'unsafe-inline' for elements). */
export const inlineStyleHashes = html => [...new Set([...html.matchAll(INLINE_STYLE)].map(m => scriptHash(m[1])))];

/** The Trusted Types policy the pages' HTML sinks and scripts' addresses go through (#6926, #7168,
 *  core/trusted-types.js): the HTML test/safe-output.test.js reviews, the addresses of the page's origin, its own blob:
 *  scripts and the assets' site, the code of the modules test/trusted-types.test.js lists (scriptFunction). */
const TRUSTED_TYPES_POLICY = 'silinx';
/** The local server's report-only policy (#6926): Trusted Types required for every script sink (HTML, script URLs,
 *  eval) and only the Silinx policy allowed, reported in the console rather than enforced (#7168); a <meta> cannot
 *  carry a report-only policy, so the static editions have none. */
export const trustedTypesReportOnly = () => `require-trusted-types-for 'script'; trusted-types ${TRUSTED_TYPES_POLICY}`;

/** The assets' site as a source of the single file's policy: its folder (a path source, `https://…/Silinx/`), never
 *  its origin, which every GitHub Pages site of the account shares (pmnmalo.github.io); the published site's folder for
 *  the development site under it (`…/Silinx/dev/`: the released site's folder holds it). */
export function siteSource(site, published) {
  const u = new URL('./', site);
  u.search = ''; u.hash = '';
  return published && u.href.startsWith(new URL('./', published).href) ? new URL('./', published).href : u.href;
}

/** Cloudflare Workers' relays (#4543, packages/silinx-relay-cloudflare): the Silinx site's pages may connect to any
 *  (anyone deploys their own, its address in their settings; core/collab-link.js workersRelay), never to another host
 *  of a scheme alone. */
export const WORKERS_SOURCES = Object.freeze(['https://*.workers.dev', 'wss://*.workers.dev']);

/** A relay's sources for connect-src (#3227): its origin and its WebSockets' (wss: for https, ws: for http), which an
 *  http(s) source does not cover. */
export const relaySources = origins => origins.flatMap(o => [o, o.replace(/^http/, 'ws')]);

/**
 * The policy: `hashes` (the inline scripts), `styles` (the inline style sheets' hashes), `scripts` (other origins scripts load from: the assets'
 * site of a single file), `connect` (other origins fetched), `meta` (in a <meta> element: without the
 * directives a <meta> cannot carry, which the browser reports as errors: frame-ancestors).
 */
export function contentSecurityPolicy({ hashes = [], styles = [], scripts = [], connect = [], meta = false, evalInWorkers = false } = {}) {
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval': Yosys in WebAssembly; a script injected into a page cannot run. The compiled simulator
    // (core/compiled-sim.js, #384) runs the JavaScript it writes for the design (new Function) in the Board
    // Emulator's worker, which the local server starts from its file, with no policy of the page's: the page itself
    // evaluates no code (#4741). evalInWorkers: 'unsafe-eval' kept, for the static editions, whose workers start
    // from Blobs (a file:// page cannot start one from a file, #512) and so run under the page's policy
    ["script-src 'self'", ...(evalInWorkers ? ["'unsafe-eval'"] : []), "'wasm-unsafe-eval'", ...scripts, ...hashes].join(' '),
    // the Silinx toolchain, Yosys and the board emulator run in workers started from Blobs
    "worker-src 'self' blob:",
    // the update check (GitHub's releases and the CHANGELOG), the iCE40's nextpnr from npm's registry (#2444), the KiCad
    // catalogue's files (raw.githubusercontent.com, gitlab.com's API: core/kicad-catalogue.js browserUrl, #4335), a shared
    // project's meeting point (#3227), the assets of a single file
    ["connect-src 'self' https://api.github.com https://raw.githubusercontent.com https://registry.npmjs.org https://gitlab.com", ...TRACKER_SOURCES, ...connect].join(' '),
    "img-src 'self' data: blob:",
    // style sheets from the page's origin and its own inline ones by their hashes (#6926): a <style> injected into a
    // page is not applied; the application's own built at run time are constructed sheets (web/js/adopt-style.js), which
    // no policy governs; style="…" attributes (the drawings' and the layout's) stay allowed
    ["style-src 'self'", ...styles].join(' '),
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    ...(meta ? [] : ["frame-ancestors 'none'"]),
    "form-action 'self'",
  ].join('; ');
}

const META = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/;
/** The policy of a page's <meta> (null: none). */
export const metaCsp = html => html.match(META)?.[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') ?? null;
/** The page with its <meta> policy (put first in <head>, before any script: a policy applies to what follows it). */
export function withMetaCsp(html, csp) {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${csp.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`;
  if (META.test(html)) return html.replace(META, () => tag);
  const at = html.indexOf('<meta charset="utf-8">');
  if (at < 0) throw new Error('no <meta charset="utf-8"> in the page');
  const end = at + '<meta charset="utf-8">'.length;
  return `${html.slice(0, end)}\n${tag}${html.slice(end)}`;
}
/** A directive's sources added to a policy ("script-src", ["'sha256-…'", "https://…"]). */
export function addSources(csp, directive, sources) {
  return csp.split('; ').map(d => (d.split(' ')[0] === directive ? [d, ...sources.filter(s => !d.split(' ').includes(s))].join(' ') : d)).join('; ');
}
