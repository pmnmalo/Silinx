In short:

- **Try it on the bench:** the micro:bit's sensors are back: its accelerometer, compass, Shake, light, sound and
  temperature, with its gesture, heading, speaker and radio, in its box of the Try it panel; its touch logo is touched
  on the board's drawing.

In detail:

- The micro:bit's sensors' controls on the bench's Try it (#8536, the maintainer's decision): the old view's controls
  (moved as they were to `web/js/microbit-sensors.js`) in the micro:bit's box of the Try it panel, as an FPGA's VGA
  monitor and serial terminal are in its box; its touch logo a part of its drawing (`web/js/circuit-draw-mcu.js`), held
  while pressed. They set the same inputs as before and as the MCP's `try_it` controls (unchanged). The old view's
  sensor tests moved onto the bench (`test/ui/microbit.test.js`).
