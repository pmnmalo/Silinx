In short:

- **Try it on a phone:** the large switches and buttons are back, in the FPGA's box of the Try it panel: a tap there works
  as a tap on the board's drawing, and both show the same state. The Try it panel takes more of the screen there, so the
  board's terminal and switches can be reached.

In detail:

- On a phone, each FPGA board's switches and buttons are repeated for a finger in its box of the bench's Try it panel, as
  the old Try it view had them under the board (#8520, #5121): 44 px each, in the board's order, with the board's name and
  the design's bit; a tap sets the same input as a tap on the drawing, and both show the run's state, paused too
  (`web/js/circuit-try-touch.js`). None on a desktop or a tablet.
- On a phone, the circuit editor's Try it panel takes at least 55% of the drawing area: at its 22% its wrapped bar left its
  body a dozen pixels (#8520).
- The phone's usability test runs on the bench's Try it (#8503, #8372).
