// The UI tests that take the browser edition's path in the server edition's page use test/ui/browser-edition.mjs's
// browserEdition (#9983, after #7174 and #9001): `api.standalone` set by hand leaves the page with no githubSignedIn, and the
// Collaboration tab, drawn meanwhile (a git status read, a language change), throws.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const DIR = new URL('./ui/', import.meta.url);
// a test that sets it another way, with its reason
const ALLOW = { 'drawing-commands.test.js': 'true for web/js/bench-firmware-ui.js alone, by who reads it' };
// `api.standalone = …` (not a comparison), or its name given to a property's writer: ['standalone', …], (api, 'standalone', …)
const SETS = /\bapi\.standalone\s*=(?![=>])|\[\s*'standalone'\s*,|defineProperty\(\s*api\s*,\s*'standalone'/;

test('#9983 no UI test sets api.standalone by hand: browserEdition does', () => {
  const by = fs.readdirSync(DIR).filter((f) => /\.m?js$/.test(f) && f !== 'browser-edition.mjs' && SETS.test(fs.readFileSync(new URL(f, DIR), 'utf8')));
  assert.deepEqual(by, Object.keys(ALLOW));
});

test('#9983 the ways it is set are found, its readings not', () => {
  for (const s of ['api.standalone = true;', "(await import('/js/api.js')).api.standalone=true", "for (const [n, f] of [['standalone', true]])", "Object.defineProperty(api, 'standalone', d)"]) assert.match(s, SETS);
  for (const s of ['if (api.standalone === true)', 'api.standalone == null', 'delete api.standalone', "path.join(tmp, 'standalone')"]) assert.doesNotMatch(s, SETS);
});
