In detail:

- **Skins, the core (#6347):** a skin is a small JSON manifest of data only (core/skin-check.js). It holds the
  frame's accent in each theme, the bar's colour, the logo's colours, drawings for three fixed places, a short
  motion and its date windows. Every skin, Silinx's own and a user's, goes through the same check: unknown keys
  refused, colours only as #rrggbb (no CSS can be written), and the accent at least 4.5 : 1 on the frame's surfaces
  in light and dark. A skin's SVG is read by a strict reader and rebuilt from an allow-list of shapes and value
  grammars (core/skin-svg.js), leaving out scripts, event handlers, links, styles, images, addresses, entities,
  comments and text, at most 16 KB. The calendar (core/skin-calendar.js) has fixed windows and windows counted
  from Easter Sunday; where windows overlap, the shortest wins. The first two skins are Winter Holidays (1–30
  December) and New Year (31 December – 2 January) (core/skins.js). Tests cover Easter against the published table
  and Gauss's algorithm, a corpus of malicious drawings and manifests each refused with its reason, and the contrast
  against WCAG's figures. The window does not use skins yet.
