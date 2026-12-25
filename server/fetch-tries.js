// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A pinned file's download, tried again when it is refused for a while (#7461: GitHub's raw files answered HTTP 429, too
// many requests, to a CI job): the Pico's firmware's, the micro:bit's, the ESP32's MicroPython build's and the UVM
// library's (server/rp2040-firmware.js, microbit-firmware.js, micropython-jspi.js, uvm-lib.js), each checking the bytes.
const TRIES = 3, RETRY_MAX_MS = 30_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const transient = status => status === 429 || status >= 500;
function retryAfter(r, n) {
  const s = Number(r.headers?.get?.('retry-after'));
  return Math.min(RETRY_MAX_MS, Number.isFinite(s) && s > 0 ? s * 1000 : 2000 * 2 ** n);
}

/** The bytes at `url` (`fetch`), asked for TRIES times in all while the answer is HTTP 429 or 5xx, after its Retry-After's
 *  seconds (RETRY_MAX_MS at most) or 2 s, then 4 s (`wait(ms)`); throws `HTTP <status>`, or the network's error at once. */
export async function fetchBytes(url, { fetch = globalThis.fetch, wait = sleep } = {}) {
  for (let n = 0; ; n++) {
    const r = await fetch(url);
    if (r.ok) return new Uint8Array(await r.arrayBuffer());
    if (!transient(r.status) || n + 1 >= TRIES) throw new Error(`HTTP ${r.status}`);
    await wait(retryAfter(r, n));
  }
}
