// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Silinx's own releases among the repository's (#7537): Check for Updates' (web/js/wizards.js), loaded when it runs, not at
// start-up. Isomorphic module.
import { compareVersions } from './version.js';

/** Whether a release's tag is one of Silinx's own (v15.30.0), not one of the repository's packages' (silinx-fpga-v…,
 *  silinx-pic24-v…, micropython-wasm-v…, #7537). */
export const isSilinxTag = (tag) => /^v\d+\.\d+\.\d+$/.test(String(tag ?? ''));

/** Silinx's newest release in GitHub's list of the repository's releases (GET /releases, #7537): its own tags only, no
 *  draft nor prerelease; null when the list has none. */
export function silinxRelease(list) {
  const own = (Array.isArray(list) ? list : []).filter((r) => r && !r.draft && !r.prerelease && isSilinxTag(r.tag_name));
  return own.reduce((best, r) => (!best || compareVersions(r.tag_name, best.tag_name) > 0 ? r : best), null);
}

/** Silinx's latest release on GitHub (`repo`: owner/name): the repository's Latest when its tag is Silinx's, else (another of
 *  its releases there, a package's: micropython-wasm-v…, silinx-fpga-v…) the newest of Silinx's own in its list of releases;
 *  throws GitHub's refusal, or when the list has none. */
export async function latestSilinxRelease(repo, fetchFn = globalThis.fetch) {
  const get = async (what) => {
    const r = await fetchFn(`https://api.github.com/repos/${repo}/${what}`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 403 ? 'GitHub rate limit reached, try again later' : `GitHub answered ${r.status}`);
    return r.json();
  };
  const latest = await get('releases/latest');
  if (isSilinxTag(latest?.tag_name)) return latest;
  const own = silinxRelease(await get('releases?per_page=100'));
  if (!own) throw new Error('no Silinx release found on GitHub');
  return own;
}
