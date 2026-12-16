In detail:

- **The site published again (#8595):** the check of what the Pages workflow publishes allows Emscripten's default home
  folder (its user web_user) in the site's copy of MicroPython's WebAssembly port for the ESP32's Worker (#8559), its
  `micropython.mjs` and nowhere else; it had stopped the site's publication since.
