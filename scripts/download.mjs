// A test corpus's file downloaded (#10651, #10956): tried again when the site does not answer or says it cannot now, so that one bad
// minute of a site does not fail the nightly. What is downloaded is checked by its caller (a pinned commit, a SHA-256).
//
//   download(url, { get, pauses, log }) -> its bytes (get: a test's own fetch; pauses: ms before each other try)

/** Three tries: 5 s after the first, 15 s after the second. */
export const PAUSES = [5000, 15000];

/** A URL's bytes, tried again after each pause on a network error (no answer in a minute too), a 5xx or a 429 answer only:
 *  another answer, as a 404, is final. */
export async function download(url, { get = fetch, pauses = PAUSES, log = console.log } = {}) {
  for (let k = 0; ; k++) {
    let why;
    try {
      const res = await get(url, { signal: AbortSignal.timeout(60000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      why = `HTTP ${res.status}`;
      if (res.status < 500 && res.status !== 429) k = pauses.length;
    } catch (e) { why = e.cause?.code || e.cause?.message || e.message; }
    if (k >= pauses.length) throw new Error(`the download failed: ${url}: ${why}`);
    log(`${url}: ${why}; tried again in ${pauses[k] / 1000} s`);
    await new Promise((r) => setTimeout(r, pauses[k]));
  }
}
