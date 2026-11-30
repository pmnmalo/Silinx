// A part's link (#6394 phase 5, core/part-link.js): made and read back to the same part (its text as written back); an
// address or its hash; and the hostile or broken links, each refused with its reason: not a part's link, empty, not
// base64, not deflate, a zip bomb (its text inflated past a package's size), a package the check refuses (a script in
// its drawing), too long. Its length against core/design-link.js's limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { partLink, readPartLink, isPartLink } from '../core/part-link.js';
import { checkPartText, PART_LIMITS } from '../core/part-check.js';
import { LINK_LIMITS } from '../core/design-link.js';
import { browserCodec } from '../core/zip.js';
import { toBase64url } from '../core/base64.js';

const MAJ3 = fs.readFileSync(new URL('./fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
const refused = async (link, reason) => assert.rejects(readPartLink(link), (e) => e.linkError && e.message === reason, reason);
const packed = async (text) => toBase64url(new Uint8Array(await browserCodec().deflate(new TextEncoder().encode(text))));

test('#6394 a part\'s link: made, read back to the same part; an address or its hash', async () => {
  const link = await partLink('https://pmnmalo.github.io/Silinx/#design=x', checkPartText(MAJ3));
  assert.match(link, /^https:\/\/pmnmalo\.github\.io\/Silinx\/#part=[A-Za-z0-9_-]+$/);
  assert.ok(link.length < 1200, `${link.length} characters: short enough for a slide`);
  const r = await readPartLink(link);
  assert.equal(r.text, MAJ3);
  assert.equal(r.part.id, 'maj3');
  assert.equal((await readPartLink(link.slice(link.indexOf('#')))).text, MAJ3);
  assert.equal(isPartLink(link), true);
  assert.equal(isPartLink('#design=abc'), false);
  assert.equal(isPartLink('#part=abc&view=try'), false);
});

test('#6394 broken and hostile part links: each refused with its reason', async () => {
  await refused('#design=abc', 'it is not a part\'s link (#part=…)');
  await refused('#part=', 'the part\'s link is empty');
  await refused('#part=a+b', 'it is not a part\'s link (#part=…)');
  await assert.rejects(readPartLink('#part=AAAA'), (e) => e.linkError && /^the part in the link does not decode \(/.test(e.message));
  // a zip bomb: a megabyte of spaces, a few hundred characters compressed: stopped at a package's size
  await assert.rejects(readPartLink(`#part=${await packed(' '.repeat(1 << 20))}`), (e) => e.linkError && /^the part in the link does not decode \(/.test(e.message));
  await refused(`#part=${await packed(MAJ3.replace('"behaviour": {', '"drawing": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" onload=\\"alert(1)\\"/>",\n  "behaviour": {'))}`,
    'the part in the link is refused: "drawing": <svg> has an attribute onload, which a part\'s drawing may not have');
  await refused(`#part=${await packed('alert(1)')}`, 'the part in the link is refused: the part\'s file is not JSON (Unexpected token \'a\', "alert(1)" is not valid JSON)');
  await refused(`#part=${'A'.repeat(LINK_LIMITS.maxEncoded + 20)}`, 'the part\'s link is too long');
  assert.equal(PART_LIMITS.bytes, 65536);
});
