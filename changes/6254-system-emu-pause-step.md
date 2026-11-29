In detail:

- **The System Emulator's Pause, then Step (#6254):** Pause while a frame ran dropped that frame's answer, so the panel
  showed an older time and the next Step jumped up to 50 ms; the frame's time and boards are shown now, the pause said
  at it, and Step moves one clock cycle from there. `test/ui/system-emu-worker.test.js`.
