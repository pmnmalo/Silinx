// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part's link (#6394, phase 5): a part package carried in a Silinx link's hash, `#part=<the package>` (its text as
// core/part-check.js writes it back, deflate-raw compressed, base64url), so a part is shared as a design is
// (core/design-link.js) with no server: the same fragment works on the Pages site and on a local server. A link comes
// from anywhere: the package is untrusted data, read within its sizes (the link's length, its text inflated no more than
// a package may weigh) and checked as an import checks it; what it gives is only a part to add, with the user's consent,
// to their library or the project (core/part-library.js, core/part-package.js). Isomorphic: the codec is the browser's
// CompressionStream (in Node too), or one given.
import { browserCodec } from './zip.js';
import { toBase64url, fromBase64url } from './base64.js';
import { checkPartText, partFile, PART_LIMITS, PartError } from './part-check.js';

// (a design link's longest, core/design-link.js LINK_LIMITS.maxEncoded: not imported, its modules not needed here)
const LINK_LIMITS = Object.freeze({ maxEncoded: 64000 });
const KEY_RE = /^#?part=([A-Za-z0-9_-]*)$/;
const linkError = (msg) => Object.assign(new Error(msg), { linkError: true });

/** Whether a link's hash (or a whole address) is a part's link. */
export const isPartLink = (link) => KEY_RE.test(String(link ?? '').replace(/^[^#]*(?=#)/, ''));

/** A checked part's link: `base` (the app's address, its hash dropped) + #part=…; throws when it is too long for a link. */
export async function partLink(base, part, { codec = browserCodec() } = {}) {
  const text = partFile(part).text;
  const enc = toBase64url(new Uint8Array(await codec.deflate(new TextEncoder().encode(text))));
  if (enc.length > LINK_LIMITS.maxEncoded) throw linkError(`the part is too large for a link (${enc.length} characters, at most ${LINK_LIMITS.maxEncoded}): share its file (Export Part…)`);
  return `${String(base).replace(/#.*$/, '')}#part=${enc}`;
}

/**
 * A part's link (an address, or its hash) read: { part, text } (the package checked, and its text written back from
 * what passed). Throws (error.linkError) on a link that is not one, too long, that does not decode, or whose package
 * the check refuses (its reason).
 */
export async function readPartLink(link, { codec = browserCodec() } = {}) {
  const hash = String(link ?? '').replace(/^[^#]*(?=#)/, '');
  if (hash.length > LINK_LIMITS.maxEncoded + 16) throw linkError('the part\'s link is too long');
  const m = KEY_RE.exec(hash);
  if (!m) throw linkError('it is not a part\'s link (#part=…)');
  if (!m[1]) throw linkError('the part\'s link is empty');
  let text;
  try {
    const bytes = await codec.inflate(fromBase64url(m[1]), PART_LIMITS.bytes);
    if (bytes.length > PART_LIMITS.bytes) throw new Error('too large');
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (e) { throw linkError(`the part in the link does not decode (${e.message})`); }
  let part;
  try { part = checkPartText(text); } catch (e) { if (e instanceof PartError) throw linkError(`the part in the link is refused: ${e.message}`); throw e; }
  return { part, text: partFile(part).text };
}
