In detail:

- **Seven Portuguese patterns in linear time (#10490):** patterns of `web/js/i18n.js` with several free parts (a pin's line in
  the emulator, a project's file taken over another, a module the project already has…) read a very long line again from
  each separator, in the square of its length: 5 s for 240,000 characters. Each part now stops at the next separator, with
  the same translations.
