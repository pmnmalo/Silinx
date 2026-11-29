// Silinx's skins (#6347, core/skins.js): each built-in is a manifest a user could have written (its JSON file checks
// the same), with dates; the calendar picks Winter Holidays in December and New Year from 31 December to 2 January; the
// choice (auto, none, an id, an id no longer there); the CSS properties are built only from checked values and are all
// listed for clearing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILT_IN_MANIFESTS, BUILT_IN_SKINS, BUILT_IN_IDS, chooseSkin, skinProperties, SKIN_PROPERTIES, SKIN_CHOICES } from '../core/skins.js';
import { checkSkin, checkSkinText, contrast, SURFACES, RESERVED_IDS } from '../core/skin-check.js';
import { SVG_NS } from '../core/skin-svg.js';

const D = (y, m, d) => new Date(y, m - 1, d, 12);

test('#6347 the built-in skins are manifests a user could have written: their JSON file checks the same', () => {
  assert.deepEqual(BUILT_IN_IDS, ['winter', 'new-year']);
  BUILT_IN_MANIFESTS.forEach((m, i) => {
    assert.deepEqual(checkSkinText(JSON.stringify(m)), BUILT_IN_SKINS[i]);
    assert.ok(BUILT_IN_SKINS[i].dates.length, `${m.id} has dates`);
    assert.ok(!RESERVED_IDS.includes(m.id));
    assert.throws(() => checkSkin(m, { reserved: BUILT_IN_IDS }), { message: `the skin's id "${m.id}" is taken` });
    for (const t of ['light', 'dark']) for (const s of SURFACES[t]) assert.ok(contrast(BUILT_IN_SKINS[i].accent[t], s) >= 4.5, `${m.id} ${t} on ${s}`);
  });
});

test('#6347 by the date: Winter Holidays from 1 to 30 December, New Year from 31 December to 2 January, none around', () => {
  const on = (y, m, d) => chooseSkin('auto', BUILT_IN_SKINS, D(y, m, d))?.id ?? null;
  assert.deepEqual([on(2026, 11, 30), on(2026, 12, 1), on(2026, 12, 24), on(2026, 12, 30), on(2026, 12, 31), on(2027, 1, 1), on(2027, 1, 2), on(2027, 1, 3)],
    [null, 'winter', 'winter', 'winter', 'new-year', 'new-year', 'new-year', null]);
  assert.deepEqual([on(2027, 3, 28), on(2027, 7, 15)], [null, null]);
});

test('#6347 the choice: none, a skin, auto, and a skin no longer there (by the date)', () => {
  assert.deepEqual(SKIN_CHOICES, ['auto', 'none']);
  assert.equal(chooseSkin('none', BUILT_IN_SKINS, D(2026, 12, 24)), null);
  assert.equal(chooseSkin('new-year', BUILT_IN_SKINS, D(2027, 7, 15)).id, 'new-year');
  assert.equal(chooseSkin('winter', BUILT_IN_SKINS, D(2026, 12, 31)).id, 'winter');
  assert.equal(chooseSkin('removed', BUILT_IN_SKINS, D(2026, 12, 24)).id, 'winter');
  assert.equal(chooseSkin('removed', BUILT_IN_SKINS, D(2027, 7, 15)), null);
});

test('#6347 the CSS properties: only checked values, every name listed for clearing', () => {
  const user = checkSkin({ format: 'silinx-skin', version: 1, id: 'mine', name: 'Mine', accent: { light: '#0a6f80', dark: '#52cfe0' },
    bar: { light: '#fafafa', dark: '#0b1a22' }, logo: { from: '#f1cf6b', to: '#b98316', fg: '#3b2600' },
    band: `<svg xmlns="${SVG_NS}" width="10" height="10"/>`, badge: `<svg xmlns="${SVG_NS}" width="10" height="10"/>`,
    cap: `<svg xmlns="${SVG_NS}" width="10" height="10"/>`, strip: { svg: `<svg xmlns="${SVG_NS}" width="10" height="4"/>`, height: 4, stretch: true } });
  for (const s of [...BUILT_IN_SKINS, user]) {
    const props = skinProperties(s);
    for (const [name, value] of props) {
      assert.ok(SKIN_PROPERTIES.includes(name), name);
      // a colour, a size, a gradient of two colours, or an image of a percent-encoded drawing: no ; { } \ or quote but the url's own
      assert.match(value, /^(?:#[0-9a-f]{6}|\d+px|auto \d+px|100% 100%|linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)|url\("data:image\/svg\+xml,[A-Za-z0-9%._~-]*"\))$/, `${s.id} ${name}`);
    }
  }
  assert.deepEqual(skinProperties(user).map(([n]) => n).sort(), [...SKIN_PROPERTIES].sort());
  assert.deepEqual(skinProperties(BUILT_IN_SKINS[0]).find(([n]) => n === '--skin-strip-size'), ['--skin-strip-size', 'auto 9px']);
  assert.deepEqual(skinProperties(BUILT_IN_SKINS[1]).find(([n]) => n === '--skin-strip-size'), ['--skin-strip-size', '100% 100%']);
});
