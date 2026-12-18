// The pages' Trusted Types policy, `silinx` (#6926, #7168; server/csp.js TRUSTED_TYPES_POLICY), one in each page and
// Worker: the HTML the application writes into its pages (trustedHtml, which test/safe-output.test.js checks to be a
// constant string, escaped by a helper, or one of the arguments it reviews), and the addresses of the scripts it starts
// (trustedScriptUrl: a Worker's, a <script>'s, the service worker's), which it takes only from the page's own origin,
// as a blob: Silinx made of its own script (scriptBlobUrl) or from the assets' site of the browser edition
// (SILINX_ASSET_LAYOUT.site); any other is refused, in a browser with no Trusted Types too. Made on its first use: no
// side effect when loaded.
//
// Isomorphic ES module, no DOM, no imports.

let policy;
// the blob: addresses of the scripts made here (this page's or Worker's own: a blob: is its maker's)
const made = new Set();

/** The policy (null where there is no Trusted Types). */
function policyOf() {
  if (policy === undefined) {
    policy = globalThis.trustedTypes?.createPolicy?.('silinx', { createHTML: (s) => s, createScriptURL: (s) => s }) ?? null;
  }
  return policy;
}

/** `html` as the policy's TrustedHTML (the string itself where there is no Trusted Types). */
export function trustedHtml(html) {
  const p = policyOf();
  return p ? p.createHTML(html) : html;
}

/** `url` if a script may be started from it, else throws: a blob: this module made, an address of the page's origin
 *  (`href`: the page's or Worker's own address; none, as in Node's tests: any path or http(s) address), or one under the
 *  assets' site
 *  (`site`, the browser edition's). */
export function allowedScriptUrl(url, { href = globalThis.location?.href, site = globalThis.SILINX_ASSET_LAYOUT?.site } = {}) {
  const s = String(url);
  if (s.startsWith('blob:')) {
    if (made.has(s)) return s;
  } else {
    let u = null;
    try { u = new URL(s, href ?? 'http://localhost/'); } catch { /* not an address */ }
    if (u && /^https?:$/.test(u.protocol)) {
      const own = href ? new URL(href) : null;
      if (!own || (own.origin !== 'null' && u.origin === own.origin)) return s;
      if (site && u.href.startsWith(new URL('./', site).href)) return s;
    }
  }
  throw new TypeError(`Silinx starts no script from ${s.slice(0, 80)}: not its page's origin, its assets' site, nor a script of its own`);
}

/** `url` as the policy's TrustedScriptURL, once allowed (allowedScriptUrl: the string itself where there is no Trusted
 *  Types; a refused one throws): the policy is this module's alone, so this check is the only way to its addresses. */
export function trustedScriptUrl(url, opts) {
  const s = allowedScriptUrl(url, opts);
  const p = policyOf();
  return p ? p.createScriptURL(s) : s;
}

/** A blob: address of the script `src` (a Worker's embedded text), one this module made: trustedScriptUrl takes it. */
export function scriptBlobUrl(src) {
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  made.add(url);
  return url;
}
