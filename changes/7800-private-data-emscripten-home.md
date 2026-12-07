In detail:

- **The site publishes again: Emscripten's home folder allowed in its MicroPython build (#7800):** the Pages workflow's
  private-data check took the home folder of Emscripten's virtual file system (its user `web_user`, the same in every
  Emscripten build, no one's) in Silinx's MicroPython build for JSPI, published under
  `assets/vendor/micropython-jspi/<release>/` since #7784, for a person's, and dev/ stopped publishing; it is allowed in
  that file, any release, at the site's root and under dev/, and still reported anywhere else
  (`scripts/check-private-data.mjs`, its test).
