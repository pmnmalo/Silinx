In detail:

- **The cable tests click with the real mouse (#7799):** bench-cable-tool, circuit-cables, system-gpio, system-spi,
  system-i2c, system-esp32 and system-bench-start dispatched a `pointerdown` alone on a board with the Cable tool and
  chose its menu's entry in the page, so they could not see a menu closed by the press's mousedown (#7795); they click
  the boards and the menu's entries with the harness's mouse now, as circuit-cable-click, system-pic24, system-pico and
  system-bench-instruments do.
