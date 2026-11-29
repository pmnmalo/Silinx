// A skin's manifest (#6347, core/skin-check.js): a good skin checked into what the page uses; each thing a skin may not
// hold refused with its reason (unknown keys, CSS where a colour goes, a drawing too big for its place, a weak contrast,
// a reserved id, a name with control characters, a file too big or not JSON); the contrast against WCAG's own figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkSkin, checkSkinText, contrast, luminance, SkinError, SKIN_LIMITS, SURFACES, MIN_CONTRAST, MIN_LOGO_CONTRAST, RESERVED_IDS,
  MOTIONS, SKIN_FORMAT, SKIN_VERSION } from '../core/skin-check.js';
import { SVG_NS } from '../core/skin-svg.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const svg = (w, h, body = '<rect width="1" height="1" fill="#ff0000"/>') => `<svg xmlns="${SVG_NS}" width="${w}" height="${h}">${body}</svg>`;
const base = () => ({ format: SKIN_FORMAT, version: SKIN_VERSION, id: 'class-12b', name: 'Class 12 B', accent: { light: '#0A6F80', dark: '#52cfe0' } });
const refused = (m, reason, opts) => assert.throws(() => checkSkin(m, opts), e => e instanceof SkinError && e.message === reason, reason);

test('#6347 contrast: WCAG 2\'s figures', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21);
  assert.equal(contrast('#ffffff', '#ffffff'), 1);
  assert.equal(contrast('#777777', '#ffffff').toFixed(2), '4.48');   // the grey known to just miss AA
  assert.equal(contrast('#767676', '#ffffff').toFixed(2), '4.54');   // … and the one known to pass
  assert.equal(luminance('#ffffff'), 1);
  assert.equal(luminance('#000000'), 0);
});

test('#6347 the surfaces an accent is read on are those of web/css/silinx.css', () => {
  const css = fs.readFileSync(path.join(ROOT, 'web/css/silinx.css'), 'utf8');
  const block = sel => css.slice(css.indexOf(`${sel} {`), css.indexOf('}', css.indexOf(`${sel} {`)));
  const val = (b, v) => new RegExp(`${v}:\\s*(#[0-9a-f]{6})`).exec(b)[1];
  for (const [t, sel] of [['light', 'html[data-ui="silinx"]'], ['dark', 'html[data-theme="dark"]']]) {
    assert.deepEqual(SURFACES[t], [val(block(sel), '--m-surface'), val(block(sel), '--m-surface-2')], t);
  }
});

test('#6347 a good skin: checked into what the page uses', () => {
  const s = checkSkin({ ...base(), name: '  Class 12 B ', bar: { dark: '#0B1A22' }, logo: { from: '#f1cf6b', to: '#b98316', fg: '#3b2600' },
    band: svg(120, 48), badge: svg(12, 12), cap: svg(30, 9), strip: { svg: svg(24, 6), height: 6 }, motion: ['spin', 'spin', 'twinkle'],
    dates: [{ from: '03-15', to: '03-17' }, { easter: [-3, 1] }] });
  assert.equal(s.name, 'Class 12 B');
  assert.deepEqual(s.accent, { light: '#0a6f80', dark: '#52cfe0' });
  assert.deepEqual(s.bar, { dark: '#0b1a22' });
  assert.deepEqual([s.band.width, s.band.height, s.strip.height, s.strip.stretch], [120, 48, 6, false]);
  assert.deepEqual(s.motion, ['spin', 'twinkle']);
  assert.deepEqual(s.dates, [{ from: '03-15', to: '03-17' }, { easter: [-3, 1] }]);
  assert.ok(Object.isFrozen(s));
  // the least: format, version, id, name, accent
  assert.deepEqual(checkSkin(base()), { id: 'class-12b', name: 'Class 12 B', accent: { light: '#0a6f80', dark: '#52cfe0' }, motion: [], dates: [] });
});

test('#6347 keys a skin may not have, and what is not an object', () => {
  refused({ ...base(), css: 'body{display:none}' }, 'the skin has "css", which a skin may not have');
  refused({ ...base(), script: 'alert(1)' }, 'the skin has "script", which a skin may not have');
  refused({ ...base(), accent: { light: '#0a6f80', dark: '#52cfe0', hover: '#000000' } }, 'the skin\'s "accent" has "hover", which a skin may not have');
  refused({ ...base(), strip: { svg: svg(4, 4), height: 4, url: 'x' } }, 'the skin\'s "strip" has "url", which a skin may not have');
  refused(JSON.parse('{"__proto__": {"x": 1}, "format": "silinx-skin"}'), 'the skin has "__proto__", which a skin may not have');
  for (const m of [null, 'x', [], 3]) refused(m, 'the skin is not an object');
  refused({ ...base(), accent: ['#000000', '#ffffff'] }, 'the skin\'s "accent" is not an object');
  refused({ ...base(), accent: new (class { constructor() { this.light = '#0a6f80'; this.dark = '#52cfe0'; } })() }, 'the skin\'s "accent" is not an object');
});

test('#6347 format, version, id, name', () => {
  refused({ ...base(), format: 'css' }, 'the skin\'s "format" is not "silinx-skin"');
  refused({ ...base(), version: 2 }, 'the skin\'s "version" is not 1');
  const id = 'the skin\'s "id" is not 2 to 32 lower-case letters, digits and hyphens, starting with a letter';
  for (const v of ['', 'x', 'Winter', '1st', 'a b', 'a_b', 'a'.repeat(33), '../x', 7]) refused({ ...base(), id: v }, id);
  for (const v of RESERVED_IDS) refused({ ...base(), id: v }, `the skin's id "${v}" is taken`);
  refused({ ...base(), id: 'winter' }, 'the skin\'s id "winter" is taken', { reserved: ['winter'] });
  const name = `the skin's "name" is not a text of 1 to ${SKIN_LIMITS.name} characters on one line`;
  for (const v of ['', '   ', 'a'.repeat(41), 'a\nb', 'a\u0000', 'a\u202eb', 'a\u2028b', 'a\u0085', 3, { en: 'x' }]) refused({ ...base(), name: v }, name);
  assert.equal(checkSkin({ ...base(), name: '<img src=x onerror=alert(1)>' }).name, '<img src=x onerror=alert(1)>');   // a text: shown as text, never as HTML
});

test('#6347 a colour is #rrggbb and nothing else: no CSS can be written where a colour goes', () => {
  for (const v of ['red', '#fff', '#ffffffff', 'rgb(0,0,0)', '#000000;}body{display:none', '#000000 !important', 'var(--m-fg)',
    'url(http://e.example/x)', '#00000g', '#000000\n', ' #000000', 'expression(alert(1))', null, 0]) {
    refused({ ...base(), accent: { light: v, dark: '#52cfe0' } }, '"accent.light" is not a colour as #rrggbb');
  }
  refused({ ...base(), bar: { dark: '</style><script>' } }, '"bar.dark" is not a colour as #rrggbb');
  refused({ ...base(), logo: { from: '#ffffff', to: '#ffffff', fg: 'black' } }, '"logo.fg" is not a colour as #rrggbb');
});

test('#6347 the accent must be readable on the frame, in each theme (and on the skin\'s own bar)', () => {
  refused({ ...base(), accent: { light: '#ffcc00', dark: '#52cfe0' } }, `"accent.light" #ffcc00 on #ffffff has a contrast of ${contrast('#ffcc00', '#ffffff').toFixed(2)} : 1, less than ${MIN_CONTRAST} : 1`);
  refused({ ...base(), accent: { light: '#0a6f80', dark: '#0a6f80' } }, `"accent.dark" #0a6f80 on #16191e has a contrast of ${contrast('#0a6f80', '#16191e').toFixed(2)} : 1, less than ${MIN_CONTRAST} : 1`);
  refused({ ...base(), bar: { dark: '#3a8fa0' } }, `"accent.dark" #52cfe0 on #3a8fa0 has a contrast of ${contrast('#52cfe0', '#3a8fa0').toFixed(2)} : 1, less than ${MIN_CONTRAST} : 1`);
  // just under on surface-2 only
  refused({ ...base(), accent: { light: '#787878', dark: '#52cfe0' } }, `"accent.light" #787878 on #ffffff has a contrast of ${contrast('#787878', '#ffffff').toFixed(2)} : 1, less than ${MIN_CONTRAST} : 1`);
  refused({ ...base(), accent: { light: '#727272', dark: '#52cfe0' } }, `"accent.light" #727272 on #f2f4f6 has a contrast of ${contrast('#727272', '#f2f4f6').toFixed(2)} : 1, less than ${MIN_CONTRAST} : 1`);
  refused({ ...base(), logo: { from: '#ffffff', to: '#b98316', fg: '#eeeeee' } }, `"logo.fg" on "logo.from" has a contrast of ${contrast('#eeeeee', '#ffffff').toFixed(2)} : 1, less than ${MIN_LOGO_CONTRAST} : 1`);
});

test('#6347 drawings: rebuilt, refused with their place\'s name, and no bigger than their place', () => {
  refused({ ...base(), band: svg(120, 48, '<script>alert(1)</script>') }, '"band": the SVG has an element <script>, which a skin\'s drawing may not have');
  refused({ ...base(), badge: svg(12, 12, '<rect fill="url(http://e.example/t.png)"/>') }, '"badge": <rect>\'s fill "url(http://e.example/t.png)" is not a value it may have');
  refused({ ...base(), band: svg(121, 48) }, '"band": the SVG is 121 × 48, more than the 120 × 48 of its place');
  refused({ ...base(), badge: svg(12, 30) }, '"badge": the SVG is 12 × 30, more than the 20 × 20 of its place');
  refused({ ...base(), cap: `<svg xmlns="${SVG_NS}"/>` }, '"cap": the SVG has no size (width and height, or a viewBox)');
  refused({ ...base(), band: { svg: svg(4, 4) } }, '"band": the drawing is not a text');
  refused({ ...base(), strip: { svg: svg(24, 6), height: 10 } }, '"strip.height" is not a whole number of pixels from 1 to 9');
  refused({ ...base(), strip: { svg: svg(24, 6), height: 2.5 } }, '"strip.height" is not a whole number of pixels from 1 to 9');
  refused({ ...base(), strip: { svg: svg(24, 6), height: 6, stretch: 'yes' } }, '"strip.stretch" is not true or false');
  refused({ ...base(), strip: { svg: svg(24, 10), height: 6 } }, '"strip.svg": the SVG is 24 × 10, more than the 480 × 9 of its place');
});

test('#6347 motion and dates', () => {
  assert.deepEqual(MOTIONS, ['twinkle', 'sparkle', 'spin']);
  assert.deepEqual([SKIN_FORMAT, SKIN_VERSION], ['silinx-skin', 1]);
  refused({ ...base(), motion: ['spin', 'shake'] }, '"motion" has "shake", not one of twinkle, sparkle, spin');
  refused({ ...base(), motion: 'spin' }, '"motion" is not a list of twinkle, sparkle, spin');
  refused({ ...base(), motion: ['spin', 'spin', 'spin', 'spin'] }, '"motion" is not a list of twinkle, sparkle, spin');
  refused({ ...base(), dates: [{ from: '02-30', to: '03-01' }] }, '"dates" 1: "from" is not a day of the year as MM-DD');
  refused({ ...base(), dates: Array(9).fill({ from: '01-01', to: '01-02' }) }, `"dates" is not a list of at most ${SKIN_LIMITS.dates} windows`);
});

test('#6347 a skin\'s file: JSON, at most 64 KB', () => {
  assert.equal(checkSkinText(JSON.stringify(base())).id, 'class-12b');
  assert.throws(() => checkSkinText('{"format": '), e => e instanceof SkinError && /^the skin's file is not JSON \(/.test(e.message));
  assert.throws(() => checkSkinText(' '.repeat(SKIN_LIMITS.bytes + 1)), { message: `the skin's file is over ${SKIN_LIMITS.bytes / 1024} KB` });
  assert.throws(() => checkSkinText(Buffer.from('x')), { message: 'the skin\'s file is not a text' });
  assert.throws(() => checkSkinText(JSON.stringify(base()), { reserved: ['class-12b'] }), { message: 'the skin\'s id "class-12b" is taken' });
});
