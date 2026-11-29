// A skin's manifest checked (#6347): every skin, Silinx's own and a user's, is the same small JSON object, data only,
// and goes through this one check before the page uses any of it. What it may hold:
//   { "format": "silinx-skin", "version": 1, "id": "class-12b", "name": "Class 12 B",
//     "accent": { "light": "#0a6f80", "dark": "#52cfe0" },          the frame's accent, in each theme (required)
//     "bar": { "light": "#…", "dark": "#…" },                       the top bar's background (optional, each)
//     "logo": { "from": "#…", "to": "#…", "fg": "#…" },             the logo's gradient and its letter
//     "band": "<svg…>",                                             the bar's empty space (at most 120 × 48)
//     "strip": { "svg": "<svg…>", "height": 6, "stretch": false },  the strip under the bar (1 to 9 px high)
//     "badge": "<svg…>", "cap": "<svg…>",                           the logo's badge (corner) and cap (top)
//     "motion": ["twinkle"],                                        the strip's, the badge's short animation
//     "dates": [{ "from": "12-01", "to": "12-30" }] }               when Automatic turns it on (core/skin-calendar.js)
// Nothing else: a key not listed is refused by its name, a colour is #rrggbb and nothing more (no CSS syntax at all),
// a drawing is rebuilt by core/skin-svg.js, and the accent must be readable on the frame (WCAG AA, 4.5 : 1, in both
// themes). No Node or DOM API.

import { cleanSvg, SkinSvgError } from './skin-svg.js';
import { windowProblem } from './skin-calendar.js';

export const SKIN_FORMAT = 'silinx-skin';
export const SKIN_VERSION = 1;
/** The most a skin's file may weigh, and how many date windows it may have. */
export const SKIN_LIMITS = Object.freeze({ bytes: 65536, dates: 8, name: 40 });
export const MOTIONS = Object.freeze(['twinkle', 'sparkle', 'spin']);
/** The frame's surfaces an accent is read on, in each theme (web/css/silinx.css --m-surface and --m-surface-2: the
 *  bar and the side panel, the tabs' rows), and the contrast it needs there. */
export const SURFACES = Object.freeze({ light: ['#ffffff', '#f2f4f6'], dark: ['#16191e', '#1d2127'] });
export const MIN_CONTRAST = 4.5;
/** The logo's letter on its gradient: a large bold letter (WCAG's 3 : 1). */
export const MIN_LOGO_CONTRAST = 3;
/** Ids no skin may take: the choices of View ▸ Skin that are not a skin. */
export const RESERVED_IDS = Object.freeze(['auto', 'off', 'none']);

export class SkinError extends Error {}

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const ID = /^[a-z][a-z0-9-]{1,31}$/;
// the places a drawing goes, and its biggest size there
const PLACES = Object.freeze({ band: [120, 48], badge: [20, 20], cap: [40, 12], strip: [480, 9] });

/** A colour's relative luminance (WCAG 2), from #rrggbb. */
export function luminance(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** Two colours' contrast ratio (WCAG 2): 1 to 21. */
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const plainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function only(obj, keys, where) {
  if (!plainObject(obj)) throw new SkinError(`${where} is not an object`);
  for (const k of Object.keys(obj)) if (!keys.includes(k)) throw new SkinError(`${where} has "${k.slice(0, 40)}", which a skin may not have`);
}
function colour(v, where) {
  if (typeof v !== 'string' || !HEX6.test(v)) throw new SkinError(`${where} is not a colour as #rrggbb`);
  return v.toLowerCase();
}
function drawing(text, place, where) {
  let d;
  try { d = cleanSvg(text); } catch (e) { if (e instanceof SkinSvgError) throw new SkinError(`${where}: ${e.message}`); throw e; }
  const [w, h] = PLACES[place];
  if (!(d.width > 0 && d.height > 0)) throw new SkinError(`${where}: the SVG has no size (width and height, or a viewBox)`);
  if (d.width > w || d.height > h) throw new SkinError(`${where}: the SVG is ${d.width} × ${d.height}, more than the ${w} × ${h} of its place`);
  return d;
}

/** A skin's manifest checked: the skin as the page uses it, its colours in lower case and its drawings rebuilt; throws
 *  SkinError with the first reason it is refused. `reserved`: ids it may not take (a user's skin: Silinx's own). */
export function checkSkin(m, { reserved = [] } = {}) {
  only(m, ['format', 'version', 'id', 'name', 'accent', 'bar', 'logo', 'band', 'strip', 'badge', 'cap', 'motion', 'dates'], 'the skin');
  if (m.format !== SKIN_FORMAT) throw new SkinError(`the skin's "format" is not "${SKIN_FORMAT}"`);
  if (m.version !== SKIN_VERSION) throw new SkinError(`the skin's "version" is not ${SKIN_VERSION}`);
  if (typeof m.id !== 'string' || !ID.test(m.id)) throw new SkinError('the skin\'s "id" is not 2 to 32 lower-case letters, digits and hyphens, starting with a letter');
  if (RESERVED_IDS.includes(m.id) || reserved.includes(m.id)) throw new SkinError(`the skin's id "${m.id}" is taken`);
  const name = m.name;
  // eslint-disable-next-line no-control-regex
  if (typeof name !== 'string' || !name.trim() || name.length > SKIN_LIMITS.name || /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(name)) {
    throw new SkinError(`the skin's "name" is not a text of 1 to ${SKIN_LIMITS.name} characters on one line`);
  }
  const skin = { id: m.id, name: name.trim() };
  only(m.accent, ['light', 'dark'], 'the skin\'s "accent"');
  skin.accent = { light: colour(m.accent.light, '"accent.light"'), dark: colour(m.accent.dark, '"accent.dark"') };
  if (m.bar !== undefined) {
    only(m.bar, ['light', 'dark'], 'the skin\'s "bar"');
    skin.bar = {};
    for (const t of ['light', 'dark']) if (m.bar[t] !== undefined) skin.bar[t] = colour(m.bar[t], `"bar.${t}"`);
  }
  for (const t of ['light', 'dark']) {
    for (const s of [...SURFACES[t], ...(skin.bar?.[t] ? [skin.bar[t]] : [])]) {
      const r = contrast(skin.accent[t], s);
      if (r < MIN_CONTRAST) throw new SkinError(`"accent.${t}" ${skin.accent[t]} on ${s} has a contrast of ${r.toFixed(2)} : 1, less than ${MIN_CONTRAST} : 1`);
    }
  }
  if (m.logo !== undefined) {
    only(m.logo, ['from', 'to', 'fg'], 'the skin\'s "logo"');
    skin.logo = { from: colour(m.logo.from, '"logo.from"'), to: colour(m.logo.to, '"logo.to"'), fg: colour(m.logo.fg, '"logo.fg"') };
    for (const k of ['from', 'to']) {
      const r = contrast(skin.logo.fg, skin.logo[k]);
      if (r < MIN_LOGO_CONTRAST) throw new SkinError(`"logo.fg" on "logo.${k}" has a contrast of ${r.toFixed(2)} : 1, less than ${MIN_LOGO_CONTRAST} : 1`);
    }
  }
  for (const place of ['band', 'badge', 'cap']) if (m[place] !== undefined) skin[place] = drawing(m[place], place, `"${place}"`);
  if (m.strip !== undefined) {
    only(m.strip, ['svg', 'height', 'stretch'], 'the skin\'s "strip"');
    const h = m.strip.height;
    if (!Number.isInteger(h) || h < 1 || h > PLACES.strip[1]) throw new SkinError(`"strip.height" is not a whole number of pixels from 1 to ${PLACES.strip[1]}`);
    if (m.strip.stretch !== undefined && typeof m.strip.stretch !== 'boolean') throw new SkinError('"strip.stretch" is not true or false');
    skin.strip = { ...drawing(m.strip.svg, 'strip', '"strip.svg"'), height: h, stretch: !!m.strip.stretch };
  }
  skin.motion = [];
  if (m.motion !== undefined) {
    if (!Array.isArray(m.motion) || m.motion.length > MOTIONS.length) throw new SkinError(`"motion" is not a list of ${MOTIONS.join(', ')}`);
    for (const x of m.motion) {
      if (!MOTIONS.includes(x)) throw new SkinError(`"motion" has "${String(x).slice(0, 20)}", not one of ${MOTIONS.join(', ')}`);
      if (!skin.motion.includes(x)) skin.motion.push(x);
    }
  }
  skin.dates = [];
  if (m.dates !== undefined) {
    if (!Array.isArray(m.dates) || m.dates.length > SKIN_LIMITS.dates) throw new SkinError(`"dates" is not a list of at most ${SKIN_LIMITS.dates} windows`);
    m.dates.forEach((w, i) => {
      const why = windowProblem(w);
      if (why) throw new SkinError(`"dates" ${i + 1}: ${why}`);
      skin.dates.push(w.easter ? { easter: [...w.easter] } : { from: w.from, to: w.to });
    });
  }
  return Object.freeze(skin);
}

/** A skin's file (its text) read and checked: the skin; throws SkinError. */
export function checkSkinText(text, opts) {
  if (typeof text !== 'string') throw new SkinError('the skin\'s file is not a text');
  if (new TextEncoder().encode(text).length > SKIN_LIMITS.bytes) throw new SkinError(`the skin's file is over ${SKIN_LIMITS.bytes / 1024} KB`);
  let m;
  try { m = JSON.parse(text); } catch (e) { throw new SkinError(`the skin's file is not JSON (${e.message})`); }
  return checkSkin(m, opts);
}
