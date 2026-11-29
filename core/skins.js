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
const egg = (x, y, fill, band) => `<g transform="translate(${x} ${y})"><path d="M0-7C3.5-7 5-1 5 2C5 5 3 7 0 7C-3 7-5 5-5 2C-5-1-3.5-7 0-7Z" fill="${fill}"/><path d="M-4.8 0L-3-1.6L-1 0L1-1.6L3 0L4.8-1.6" stroke="${band}" stroke-width="1.1" fill="none"/></g>`;
const flower = (x, y, petal, heart) => `<g transform="translate(${x} ${y})" fill="${petal}">${[0, 72, 144, 216, 288].map(a => `<ellipse rx="1.6" ry="2.6" cy="-2.6" transform="rotate(${a})"/>`).join('')}<circle r="1.4" fill="${heart}"/></g>`;
const leaf = (x, y, a, fill) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M0-7C4-4 4 3 0 7C-4 3-4-4 0-7Z" fill="${fill}"/><path d="M0-6V8" stroke="#6b3b12" stroke-width=".7"/></g>`;
const pumpkin = (x, y) => `<g transform="translate(${x} ${y})"><ellipse rx="4" ry="4.6" cx="-3" fill="#e07a1f"/><ellipse rx="4" ry="4.6" cx="3" fill="#e07a1f"/><ellipse rx="3.6" ry="5" fill="#f08c2e"/><path d="M0-5Q.5-7.5 2-8" stroke="#4f7a2a" stroke-width="1.3" fill="none"/></g>`;
const sun = (x, y, r) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#f6b93b"/>${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M0-${r + 2}V-${r + 4.5}" stroke="#f6b93b" stroke-width="1.4" stroke-linecap="round" transform="rotate(${a})"/>`).join('')}</g>`;
const gull = (x, y) => `<path d="M${x} ${y}q3-3 6 0q3-3 6 0" stroke="#6b7b88" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
const mask = (x, y, fill) => `<path transform="translate(${x} ${y})" fill-rule="evenodd" fill="${fill}" d="M-9-3Q0-6 9-3Q8 5 3 5Q0 2-3 5Q-8 5-9-3ZM-6-1.2a2 1.4 0 1 0 4 0a2 1.4 0 1 0-4 0ZM2-1.2a2 1.4 0 1 0 4 0a2 1.4 0 1 0-4 0Z"/>`;
const streamer = (x, y, colour) => `<path d="M${x} ${y}q4-5 8 0t8 0t8 0" stroke="${colour}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;

/** The manifests of Silinx's skins, in View ▸ Skin's order. Winter holidays is inclusive (Christmas, Hanukkah, the
 *  solstice…): lights, snow and stars, no one tradition's symbols. Carnival and Easter are counted from Easter Sunday. */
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
  {
    format: 'silinx-skin', version: 1, id: 'carnival', name: 'Carnival',
    accent: { light: '#a3237a', dark: '#f07ac8' }, bar: { dark: '#1b1024' },
    band: SVG(120, 48, streamer(4, 14, '#d63c8f') + mask(52, 30, '#7a3fc4') + streamer(78, 12, '#1aa39a')
      + '<circle cx="34" cy="9" r="1.5" fill="#f2b51c"/><circle cx="96" cy="36" r="1.6" fill="#d63c8f"/><circle cx="112" cy="22" r="1.3" fill="#1aa39a"/><circle cx="20" cy="38" r="1.4" fill="#f2b51c"/>'),
    strip: { svg: SVG(24, 5, ['#d63c8f', '#f2b51c', '#1aa39a', '#7a3fc4'].map((f, i) => `<path d="M${i * 6} 2.5L${i * 6 + 3} 0L${i * 6 + 6} 2.5L${i * 6 + 3} 5Z" fill="${f}"/>`).join('')), height: 5 },
    badge: SVG(20, 12, mask(10, 6, '#7a3fc4')),
    dates: [{ easter: [-50, -46] }],   // (Saturday to Ash Wednesday)
  },
  {
    format: 'silinx-skin', version: 1, id: 'easter', name: 'Easter',
    accent: { light: '#6247b8', dark: '#b9a4ff' }, bar: { dark: '#181726' },
    band: SVG(120, 48, egg(16, 26, '#f5b8c8', '#ffffff') + flower(44, 12, '#f7d96b', '#e98a3a') + egg(70, 30, '#b9d8f5', '#7b5cd6') + flower(96, 36, '#c7b4f5', '#f7d96b') + egg(110, 14, '#c6ebc0', '#e98a3a')),
    strip: { svg: SVG(40, 6, '<path d="M0 6Q2 1 3 6M5 6Q7 0 8 6M11 6Q13 2 14 6M18 6Q20 0 21 6M25 6Q27 2 28 6M31 6Q33 1 34 6M36 6Q38 2 39 6" stroke="#7fbf6a" stroke-width="1" fill="none"/>'), height: 6 },
    badge: SVG(12, 12, flower(0, 0, '#f5b8c8', '#f7d96b'), '-6 -6 12 12'),
    dates: [{ easter: [-3, 1] }],   // (Maundy Thursday to Easter Monday)
  },
  {
    format: 'silinx-skin', version: 1, id: 'summer', name: 'Summer',
    accent: { light: '#0a6f80', dark: '#52cfe0' }, bar: { dark: '#0b1a22' },
    band: SVG(120, 48, sun(24, 22, 5) + gull(64, 14) + gull(80, 30) + gull(104, 18)),
    strip: { svg: SVG(24, 6, '<path d="M0 4Q6 0 12 4T24 4" stroke="#2a9fb8" stroke-width="1.4" fill="none"/>'), height: 6 },
    badge: SVG(14, 14, sun(0, 0, 3), '-7 -7 14 14'),
    motion: ['spin'],
    dates: [{ from: '06-21', to: '09-22' }],
  },
  {
    format: 'silinx-skin', version: 1, id: 'autumn', name: 'Autumn',
    accent: { light: '#b0450c', dark: '#f59a52' }, bar: { dark: '#1d140e' },
    band: SVG(120, 48, leaf(14, 16, 30, '#d9622b') + leaf(40, 34, -40, '#b8860b') + pumpkin(70, 24) + leaf(98, 14, 70, '#c0392b') + leaf(112, 36, -10, '#e09a2b')),
    strip: { svg: SVG(60, 7, leaf(8, 3.5, 90, '#d9622b') + leaf(30, 3.5, 70, '#b8860b') + leaf(50, 3.5, 110, '#c0392b')), height: 7 },
    badge: SVG(12, 12, leaf(0, 0, 35, '#d9622b'), '-6 -6 12 12'),
    dates: [{ from: '10-24', to: '11-02' }],   // (Halloween and All Saints' Day)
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
