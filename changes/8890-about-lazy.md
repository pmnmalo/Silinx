In detail:

- **The start-up's headroom (#8890):** the About dialog moves, as it is, to a module of its own loaded on first use,
  `web/js/about-dialog.js`, and the open-source components' list (`core/third-party.js`) with it, as Toolchain Settings
  did (#6800): one module and 20 KiB fewer at start-up (645 modules, 3,607 KiB), room for the HDL front end's UVM (#8665).
  Tests: boot-size (the two modules out of the start-up), ui/app and ui/standalone (the dialog as before).
