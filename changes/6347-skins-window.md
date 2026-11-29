In short:

- **Seasonal skins:** the window takes a look for the time of year (View ▸ Skin): Winter Holidays in December, New
  Year from 31 December to 2 January. It changes only the frame's accent, the top bar, the logo and a few small
  drawings, in light and dark. Automatic (by Date) is the default, and No Skin turns it off.

In detail:

- **The skin in the window (#6347):** web/js/skins.js is loaded after start-up, so app.js's static closure gains only
  web/js/skin-pref.js. It shows the chosen skin, or the skin of the day for Automatic, and looks again at midnight.
  Its values reach the page only as custom properties on <html> built from the checked manifest, through
  style.setProperty. web/css/skins.css redefines the accent on the top bar, the side panel and the documents' tabs
  only, never on a document or the console. It also puts the drawings in their places with pointer-events: none, and
  shows them neither when printing nor in forced colours. The motion lasts a few seconds and only plays under
  prefers-reduced-motion: no-preference. View ▸ Skin and the header's Settings offer Automatic (by Date), No Skin and
  Silinx's skins, translated into Portuguese; ?skin=off in the address turns skins off for that page. It is a view
  setting, so it has no MCP tool, as the theme has none. The UI tests run with no skin (the harness), and
  test/ui/skins.test.js covers the menu, the frame only, light and dark, No Skin, the date, ?skin=off, reduced motion
  and the Portuguese labels. Docs: features, UI guidelines.
