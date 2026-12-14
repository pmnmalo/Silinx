In short:

- **Try it on the bench:**
  - each board's power switch can be clicked on its drawing, the DE0-CV's red button too;
  - a board's button can be Shift+clicked to keep it pressed, and Shift+clicked again to let it go;
  - no browser menu comes up over the bench while Try it runs;
  - after a Power cycle, the switches are drawn off, as the run has them;
  - on a narrow screen, Design's side panel folds to make room for the board;
  - the status line puts fields on another row instead of cutting them off;
  - the parts panel's tips are in Portuguese.

In detail:

- The FPGA and app-wide Try it tests moved from the old Try it view onto the bench's Try it (#8503, #8372 phase 6g):
  - every board drawn and checked on the bench (emu-boards, emu-zynq-boards), with no sample;
  - emulator-parts, system-emu-fpga and sim-emu;
  - the app's reload, the dark theme's contrast, memory, the narrow screen and the tablet;
  - the Tasks interface's board fit, Watch, VGA monitor and status line;
  - the usability tests' Try it actions (test/usability/lib/emu-actions.js: emulator, flow, tablet).
  - The old view's breadboard kits and Pmod modules, its power LED, its controls' tooltips and its keyboard power toggle
    have no bench counterpart, by the maintainer's decision for the kits and modules (#5641).
- **The DE0-CV's power button is a control (#8504):** its red button is one of the board's places, clicked as every
  board's power switch is.
- **The bench's power switch works (#8505):** a board's power switch, clicked on its drawing, turns the board off (dark,
  its switch drawn down) and on again.
- **No context menu while Try it runs (#8506):** a long press, or a right-click, over the bench's drawing brings up neither
  the part's menu nor the browser's.
- **The parts panel's tips in Portuguese (#8507):** "<part>: click it, then the drawing (Esc: done)", with the part's
  name translated.
- **A Power cycle draws the switches off (#8508):** the boards' switches, buttons and knobs are drawn as the new run has
  them, off and at rest. Before, they were drawn as before the Power cycle.
- **Try it's panel and the status line on a narrow window (#8509):** Try it's panel is never shorter than its bar, which
  spilled over the status line. The circuit editor's status line puts its fields on another row, each one whole.
- **The bench's board folds Design's side panel on a narrow screen (#8511):** a drawing running the bench's Try it counts
  as a board open (`isBoardRun`), as the old view's did (#5299).
- **A button kept pressed by Shift+click (#8512):** a board's button Shift+clicked stays pressed until it is
  Shift+clicked again, then is let go at once, paused too.
- **A board's power switch clicked twice quickly stays on (#8525):** on the bench's Try it, its drawing showed the switch
  as the worker's last state had it, so a second click before the next state turned the board off again and its VGA
  picture never came back. The drawing now shows it as its last click set it, dark at once when off, and a click's
  answer is read for that click (a second click meanwhile warned that the design was not started again).
- **The event-driven engine's first run after the compiled one is short again (#8528):** a run started again (Power
  cycle, an FPGA's engine changed) kept the last run's length, the compiled engine's 50 ms of board time, seconds of the
  event-driven engine's; its length now starts again from the least.
