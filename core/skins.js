// Silinx's skins (#6347): seasonal looks of the window's frame (the top bar, the side panel, the documents' tabs, the
// logo), never of a document, the console, a menu or a dialog. Each is a manifest of core/skin-check.js, the format a
// user's skin has too, and goes through the same check (BUILT_IN_SKINS is checked on load). The page sets what
// skinProperties returns on <html> (web/js/skins.js) and web/css/skins.css puts it in its places. No Node or DOM API.

import { checkSkin } from './skin-check.js';
import { skinOnDate } from './skin-calendar.js';
import { svgUrl } from './skin-svg.js';

const flake = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})" stroke="#7fa6bf" stroke-width="1.1" stroke-linecap="round" fill="none"><path d="M0-6V6M-5.2-3L5.2 3M-5.2 3L5.2-3"/><path d="M-1.6-4.6L0-3.2L1.6-4.6M-1.6 4.6L0 3.2L1.6 4.6M-4.8-.8L-3.2 0L-4.8 .8M4.8-.8L3.2 0L4.8 .8"/></g>`;
const star = (fill, stroke) => `<path d="M0-6L1.3-1.3L6 0L1.3 1.3L0 6L-1.3 1.3L-6 0L-1.3-1.3Z" fill="${fill}" stroke="${stroke}" stroke-width=".5"/>`;
const SVG = (w, h, body, vb = `0 0 ${w} ${h}`) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}">${body}</svg>`;

/** The manifests of Silinx's skins, in View ▸ Skin's order. Winter holidays is inclusive (Christmas, Hanukkah, the
 *  solstice…): lights, snow and stars, no one tradition's symbols. */
export const BUILT_IN_MANIFESTS = Object.freeze([
  {
    format: 'silinx-skin', version: 1, id: 'winter', name: 'Winter Holidays',
    accent: { light: '#18704a', dark: '#5cc98f' }, bar: { dark: '#0f1c1a' },
    band: SVG(120, 48, flake(14, 14, 1) + flake(44, 35, 0.7) + flake(100, 17, 0.85)),
    strip: { svg: SVG(112, 9, '<path d="M0 1Q14 5 28 1T56 1T84 1T112 1" stroke="#8a8f96" stroke-width=".8" fill="none"/>'
      + [[14, '#d93a3f'], [42, '#e7b52c'], [70, '#2f9e5b'], [98, '#3b86c9']].map(([x, f]) => `<ellipse cx="${x}" cy="5.6" rx="2.2" ry="2.9" fill="${f}"/>`).join('')), height: 9 },
    cap: SVG(30, 9, '<path d="M1 6C1 2 4 1 8 1H22C26 1 29 2 29 6C27 4 25 8 22 5C20 8 17 4 15 7C13 4 10 8 8 5C5 8 3 4 1 6Z" fill="#ffffff" stroke="#d5dee6" stroke-width=".6"/>'),
    motion: ['twinkle'],
    dates: [{ from: '12-01', to: '12-30' }],
  },
  {
    format: 'silinx-skin', version: 1, id: 'new-year', name: 'New Year',
    accent: { light: '#8a5d00', dark: '#f0c75e' }, bar: { dark: '#0e1430' },
    logo: { from: '#f1cf6b', to: '#b98316', fg: '#3b2600' },
    band: SVG(120, 48, '<rect x="6" y="9" width="5" height="2.4" rx="1" fill="#e0a526" transform="rotate(25 8 10)"/><circle cx="30" cy="34" r="1.7" fill="#d6457a"/>'
      + '<rect x="47" y="17" width="4.5" height="2.2" rx="1" fill="#3a8fd6" transform="rotate(-30 49 18)"/><circle cx="66" cy="9" r="1.4" fill="#e0a526"/>'
      + '<rect x="80" y="33" width="5" height="2.4" rx="1" fill="#35a776" transform="rotate(40 82 34)"/><circle cx="101" cy="20" r="1.6" fill="#8d5bd6"/>'
      + `<g transform="translate(113 38) scale(.58)">${star('#e0a526', '#e0a526')}</g>`),
    strip: { svg: SVG(400, 2, '<defs><linearGradient id="gold"><stop offset="0" stop-color="#c9962a" stop-opacity="0"/><stop offset=".15" stop-color="#c9962a"/>'
      + '<stop offset=".5" stop-color="#f3d77a"/><stop offset=".85" stop-color="#c9962a"/><stop offset="1" stop-color="#c9962a" stop-opacity="0"/></linearGradient></defs>'
      + '<rect width="400" height="2" fill="url(#gold)"/>'), height: 2, stretch: true },
    badge: SVG(12, 12, star('#f3d77a', '#b98316'), '-6 -6 12 12'),
    motion: ['sparkle'],
    dates: [{ from: '12-31', to: '01-02' }],
  },
]);

/** Silinx's skins, checked as a user's are. */
export const BUILT_IN_SKINS = Object.freeze(BUILT_IN_MANIFESTS.map(m => checkSkin(m)));
export const BUILT_IN_IDS = Object.freeze(BUILT_IN_SKINS.map(s => s.id));

/** View ▸ Skin's choice: 'auto' (by the calendar, the default), 'none', or a skin's id. */
export const SKIN_CHOICES = Object.freeze(['auto', 'none']);

/** The skin to show: none for 'none'; the chosen skin; by the date for 'auto' or for a skin no longer there (a user's
 *  removed). `skins`: Silinx's and the user's, checked. */
export function chooseSkin(choice, skins, date) {
  if (choice === 'none') return null;
  if (choice !== 'auto') { const s = skins.find(x => x.id === choice); if (s) return s; }
  return skinOnDate(skins, date);
}

/** A checked skin's CSS custom properties, [name, value] pairs set on <html> (web/css/skins.css reads them): each
 *  value is built here from the checked colours, numbers and rebuilt drawings, never from the manifest's text. */
export function skinProperties(skin) {
  const out = [['--skin-accent-light', skin.accent.light], ['--skin-accent-dark', skin.accent.dark]];
  for (const t of ['light', 'dark']) if (skin.bar?.[t]) out.push([`--skin-bar-${t}`, skin.bar[t]]);
  if (skin.logo) out.push(['--skin-logo-bg', `linear-gradient(135deg, ${skin.logo.from}, ${skin.logo.to})`], ['--skin-logo-fg', skin.logo.fg]);
  if (skin.band) out.push(['--skin-band', svgUrl(skin.band.svg)]);
  if (skin.strip) {
    out.push(['--skin-strip', svgUrl(skin.strip.svg)], ['--skin-strip-h', `${skin.strip.height}px`],
      ['--skin-strip-size', skin.strip.stretch ? '100% 100%' : `auto ${skin.strip.height}px`]);
  }
  if (skin.badge) out.push(['--skin-badge', svgUrl(skin.badge.svg)]);
  if (skin.cap) out.push(['--skin-cap', svgUrl(skin.cap.svg)]);
  return out;
}
/** Every property skinProperties may set, to clear them when the skin changes. */
export const SKIN_PROPERTIES = Object.freeze(['--skin-accent-light', '--skin-accent-dark', '--skin-bar-light', '--skin-bar-dark', '--skin-logo-bg',
  '--skin-logo-fg', '--skin-band', '--skin-strip', '--skin-strip-h', '--skin-strip-size', '--skin-badge', '--skin-cap']);
