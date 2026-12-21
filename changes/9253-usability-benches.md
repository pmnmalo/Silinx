In detail:

- **Usability: benches of several devices (#9253, area C):** two new sessions.
  - `test/usability/bench-build.test.js` works on the uart-avr example's bench in its components view: its UART cable
    deleted and drawn again with the Cable tool (each device's menu its interfaces; Undo, Redo), and a Terminal placed
    from the Instruments and deleted (Undo, Redo).
  - `test/usability/bench-run.test.js` builds uart-avr with Build All (its plan and each node's steps), simulates it with
    Simulate Bench (the link inspector's bytes both ways, Run 100 ms, its waves), and tries the uart-two-fpga example on
    its bench: the sender's BTN0 clicked, the receiver's display and LEDs read, then Pause, Power cycle and Max speed.
  - After every step they check the project's state, the Errors and Warnings tabs and the console's lines exactly, in
    English and in Portuguese (`test/usability/lib/bench-actions.js`). A step waits for the open bench's autosave
    before it reads the project.
  - Three known bugs have scenarios of their own, as to-dos: Check Bench's warnings in the Warnings tab (#9260), a
    board that joins nothing in Check Bench (#9258), and a Terminal's placement undone in one step (#9261).
  - The weekly Usability workflow runs in three parts a configuration instead of two (`.github/workflows/usability.yml`),
    each part about 7 minutes.
