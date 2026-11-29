In detail:

- **The UI tests without the menu bar (#6410):** the tests and the documentation's screenshots wait for the app's boot
  by its own markers (the harness's `page.booted({ devices, startup })`: `window.SilinxApp`, its menus' definitions,
  `window.Silinx.devices`, `startupChecked`), not the hidden menu bar's titles; the harness's `openMenu` and `menu` find
  a menu in `window.SilinxApp.S.menus` by its name, in English or as translated, and never read `#menubar` (its clicks
  on the bar's titles go); the tests that read the bar's titles read the menus' definitions or the page's language,
  those that only checked it hidden check it absent or hidden. Change Mode's test waits two frames after a card is
  chosen before it waits for its plan (on a loaded machine its note was read before the plan's reading had begun). The
  app is unchanged.
