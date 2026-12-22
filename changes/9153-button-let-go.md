In detail:

- **Tests: a button pressed twice on a bench's run (#9153):** the run holds a button let go until the design had a real
  press. `test/ui/system-emu-fpga.test.js` counts the pause before the next press from when the run lets it go, not from
  the call: on a slow runner the design saw one long press, and sent its message once.
