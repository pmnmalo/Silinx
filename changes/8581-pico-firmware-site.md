In short:

- **A Raspberry Pi Pico in the browser edition:** Try it on the bench of a Pico project (clock-pico) runs its MicroPython
  in the browser edition too, instead of saying that a Pico runs with Silinx on your computer.

In detail:

- **The Pico's firmware published with the site's assets (#8581):** the Pico's and the Pico 2's MicroPython and
  CircuitPython `.uf2` and the RP2040's bootrom, the build's copies of the local server's (pinned by their SHA-256), in
  `assets/vendor/rp2040/<release>/` (`RP2040_FIRMWARE_RELEASE`, about 5 MB, read only by a Pico's run), with a
  `NOTICE.txt` of their origins, licences and mufplib's source; the page gives the bench's Worker its address
  (`core/worker-assets.js`, the layout's `rp2040`). NOTICE and THIRD-PARTY-NOTICES.md say so.
