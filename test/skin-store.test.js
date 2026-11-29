// The user's own skins as a browser keeps them (#6347, core/skin-store.js): a skin's file added (checked, its drawings
// rebuilt, kept as the manifest that passed, never as the file's text), replaced by its id, removed, exported; hostile
// files refused with their reasons (a script, an address, an entity, CSS where a colour goes, a huge file, Silinx's own
// ids, the limit of skins); kept skins changed outside Silinx checked again when read, each bad one left out with its
// reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSkin, readStore, storeText, removeSkin, skinFile, manifestOf, saveSkin, skinTemplate, MAX_USER_SKINS } from '../core/skin-store.js';
import { checkSkin, checkSkinText, SkinError, SKIN_LIMITS } from '../core/skin-check.js';
import { SVG_NS } from '../core/skin-svg.js';
import { BUILT_IN_SKINS } from '../core/skins.js';

const good = (id = 'class-12b', extra = {}) => ({ format: 'silinx-skin', version: 1, id, name: `Class ${id}`, accent: { light: '#0a6f80', dark: '#52cfe0' }, ...extra });
const file = m => JSON.stringify(m);
const refusedAdd = (skins, text, reason) => assert.throws(() => addSkin(skins, text), e => e instanceof SkinError && e.message === reason, reason);

test('#6347 a skin\'s file added, replaced by its id, removed; kept as the manifest that passed', () => {
  const band = `<svg xmlns='${SVG_NS}' width='20' height='10'><rect width='4' height='4' fill='#FF0000'/></svg>`;
  let r = addSkin([], file(good('aa', { band, motion: ['spin'], dates: [{ easter: [-3, 1] }] })));
  assert.deepEqual([r.replaced, r.skins.map(s => s.id)], [false, ['aa']]);
  r = addSkin(r.skins, file(good('bb')));
  assert.deepEqual(r.skins.map(s => s.id), ['aa', 'bb']);
  // the same id again: replaced in its place
  r = addSkin(r.skins, file({ ...good('aa'), name: 'A again' }));
  assert.deepEqual([r.replaced, r.skins.map(s => `${s.id}:${s.name}`)], [true, ['aa:A again', 'bb:Class bb']]);
  // what is kept: the manifest written back (the drawing rebuilt, double quotes; colours in lower case), read back the same
  const first = addSkin([], file(good('aa', { band, accent: { light: '#0A6F80', dark: '#52CFE0' } }))).skins;
  const text = storeText(first);
  assert.ok(!text.includes("'"), 'the file\'s own text is not kept');
  assert.equal(JSON.parse(text)[0].band, `<svg xmlns="${SVG_NS}" width="20" height="10"><rect width="4" height="4" fill="#FF0000"/></svg>`);
  assert.deepEqual(JSON.parse(text)[0].accent, { light: '#0a6f80', dark: '#52cfe0' });
  assert.deepEqual(readStore(text), { skins: first, dropped: [] });
  assert.deepEqual(removeSkin(r.skins, 'aa').map(s => s.id), ['bb']);
  assert.deepEqual(removeSkin(r.skins, 'nope').map(s => s.id), ['aa', 'bb']);
});

test('#6347 manifestOf: a checked skin written back checks into itself (Silinx\'s and a user\'s)', () => {
  for (const s of [...BUILT_IN_SKINS, checkSkin(good('xx', { bar: { light: '#fafafa' }, strip: { svg: `<svg xmlns="${SVG_NS}" width="4" height="4"/>`, height: 4, stretch: true } }))]) {
    assert.deepEqual(checkSkin(manifestOf(s)), s, s.id);
  }
});

test('#6347 export: the skin\'s file, named by its id, that imports back the same', () => {
  const s = checkSkin(good('class-12b'));
  const f = skinFile(s);
  assert.equal(f.name, 'class-12b.silinx-skin.json');
  assert.deepEqual(checkSkinText(f.text), s);
  assert.ok(f.text.endsWith('}\n'));
});

test('#6347 hostile files refused, each with its reason, nothing kept', () => {
  const kept = [checkSkin(good('mine'))];
  const svgOf = body => `<svg xmlns="${SVG_NS}" width="20" height="10">${body}</svg>`;
  refusedAdd(kept, file(good('xx', { band: svgOf('<script>alert(1)</script>') })), '"band": the SVG has an element <script>, which a skin\'s drawing may not have');
  refusedAdd(kept, file(good('xx', { badge: svgOf('<rect onload="alert(1)"/>') })), '"badge": <rect> has an attribute onload, which a skin\'s drawing may not have');
  refusedAdd(kept, file(good('xx', { band: svgOf('<rect fill="url(https://e.example/track.png)"/>') })), '"band": <rect>\'s fill "url(https://e.example/track.png)" is not a value it may have');
  refusedAdd(kept, file(good('xx', { band: svgOf('<image href="https://e.example/x.png"/>') })), '"band": the SVG has an element <image>, which a skin\'s drawing may not have');
  refusedAdd(kept, file(good('xx', { cap: `<!DOCTYPE svg [<!ENTITY a "aaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]>${svgOf('')}` })), '"cap": the SVG has a DOCTYPE, an entity or a CDATA section');
  refusedAdd(kept, file(good('xx', { band: svgOf('<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>') })), '"band": the SVG has an element <foreignObject>, which a skin\'s drawing may not have');
  refusedAdd(kept, file(good('xx', { accent: { light: '#000000;}body{display:none}', dark: '#52cfe0' } })), '"accent.light" is not a colour as #rrggbb');
  refusedAdd(kept, file(good('xx', { css: '@import url(https://e.example/x.css)' })), 'the skin has "css", which a skin may not have');
  refusedAdd(kept, `{"format":"silinx-skin","version":1,"id":"x","name":"x","accent":{"light":"#0a6f80","dark":"#52cfe0"},"pad":"${'a'.repeat(SKIN_LIMITS.bytes)}"}`,
    `the skin's file is over ${SKIN_LIMITS.bytes / 1024} KB`);
  assert.throws(() => addSkin(kept, 'alert(1)'), e => e instanceof SkinError && /^the skin's file is not JSON \(/.test(e.message));
  refusedAdd(kept, file(good('winter')), 'the skin\'s id "winter" is taken');
  refusedAdd(kept, file(good('auto')), 'the skin\'s id "auto" is taken');
  refusedAdd(kept, file(good('xx', { accent: { light: '#ffff00', dark: '#52cfe0' } })), `"accent.light" #ffff00 on #ffffff has a contrast of 1.07 : 1, less than 4.5 : 1`);
});

test('#6347 at most MAX_USER_SKINS kept: one more refused, a replacement still taken', () => {
  let skins = [];
  for (let i = 0; i < MAX_USER_SKINS; i++) skins = addSkin(skins, file(good(`s${i}`))).skins;
  refusedAdd(skins, file(good('one-more')), `this browser keeps at most ${MAX_USER_SKINS} skins (View ▸ Skin ▸ Remove Skin… removes one)`);
  assert.equal(addSkin(skins, file({ ...good('s3'), name: 'Three' })).skins[3].name, 'Three');
});

test('#6347 kept skins changed outside Silinx: checked again, each bad one left out with its reason', () => {
  const ok = manifestOf(checkSkin(good('ok')));
  assert.deepEqual(readStore(null), { skins: [], dropped: [] });
  assert.deepEqual(readStore(''), { skins: [], dropped: [] });
  assert.deepEqual(readStore('{x'), { skins: [], dropped: ['the kept skins are not JSON'] });
  assert.deepEqual(readStore('{"a":1}'), { skins: [], dropped: ['the kept skins are not a list'] });
  const r = readStore(JSON.stringify([ok, { ...good('evil'), band: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><script>x</script></svg>' },
    good('winter'), ok, { ...good('cc'), accent: { light: 'red', dark: '#52cfe0' } }, null]));
  assert.deepEqual(r.skins.map(s => s.id), ['ok']);
  assert.deepEqual(r.dropped, ['"band": the SVG has an element <script>, which a skin\'s drawing may not have', 'the skin\'s id "winter" is taken', 'the id "ok" twice',
    '"accent.light" is not a colour as #rrggbb', 'the skin is not an object']);
  // more than the limit: the first ones kept
  const many = Array.from({ length: MAX_USER_SKINS + 3 }, (_, i) => manifestOf(checkSkin(good(`s${i}`))));
  const m = readStore(JSON.stringify(many));
  assert.deepEqual([m.skins.length, m.dropped], [MAX_USER_SKINS, [`more than ${MAX_USER_SKINS} skins`]]);
});

test('#6347 New Skin…\'s template: a skin that passes, its id free', () => {
  const t = skinTemplate();
  assert.equal(checkSkinText(t).id, 'my-skin');
  assert.equal(JSON.parse(skinTemplate(['my-skin', 'my-skin-2'])).id, 'my-skin-3');
  assert.ok(t.endsWith('}\n') && t.includes('\n  "accent"'), 'written to be read and edited');
});

test('#6347 a skin\'s JSON saved from New Skin… and Edit Skin…: a new one added, an edited one replaced in its place, ids kept apart', () => {
  let { skins } = saveSkin([], file(good('aa')));
  ({ skins } = saveSkin(skins, file(good('bb'))));
  assert.deepEqual(skins.map(s => s.id), ['aa', 'bb']);
  // New Skin… with an id the user has: refused (Edit Skin… changes that one)
  assert.throws(() => saveSkin(skins, file(good('aa'))), { message: 'one of your skins has the id "aa" already' });
  // Edit Skin…: the same id, or a new one, in its place; not another's
  ({ skins } = saveSkin(skins, file({ ...good('aa'), name: 'A two' }), { editing: 'aa' }));
  assert.deepEqual(skins.map(s => `${s.id}:${s.name}`), ['aa:A two', 'bb:Class bb']);
  ({ skins } = saveSkin(skins, file(good('cc')), { editing: 'aa' }));
  assert.deepEqual(skins.map(s => s.id), ['cc', 'bb']);
  assert.throws(() => saveSkin(skins, file(good('bb')), { editing: 'cc' }), { message: 'one of your skins has the id "bb" already' });
  // the one edited gone meanwhile: added
  assert.deepEqual(saveSkin(skins, file(good('dd')), { editing: 'gone' }).skins.map(s => s.id), ['cc', 'bb', 'dd']);
  // the same checks as a file's: hostile text refused with its reason
  assert.throws(() => saveSkin(skins, file(good('ee', { band: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><script>x</script></svg>' }))),
    { message: '"band": the SVG has an element <script>, which a skin\'s drawing may not have' });
  assert.throws(() => saveSkin(skins, '{'), e => e instanceof SkinError && /^the skin's file is not JSON/.test(e.message));
});
