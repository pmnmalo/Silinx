In short:

- **Try it's panel, the same everywhere:** in the schematic, the circuit and the bench, the state diagram, the ASM
  chart, the Petri net, the part and a processor's program, Try it opens one panel below the drawing (or the code): its
  green bar with "Try it", its buttons, ⇆ (to the left) and ✕, its inputs and outputs below. Starting it collapses the
  side panels and leaves the view where it was; ending it puts the side panels back as they were.

In detail:

- **Try it's panel, one shape and one behaviour (#8138):** `web/js/try-panel.js` and `web/css/try-panel.css` are every
  editor's Try it panel: at the bottom, its bar a green dot and "Try it", its own buttons, ⇆ and ✕ last, its body below.
  The schematic's and the circuit's Try it bars above the canvas are now that panel below it (their Stop its ✕; their
  body the ports' or the parts' inputs and outputs, and the schematic's time); the part editor's Try it gets the panel
  (its inputs and outputs, a Reset); a processor's program's panel takes its shape and ⇆. Started, the side panels
  collapse, those of no use disabled, and no editor zooms to fit any more (the state diagram did); ended, each side
  panel is as it was. Each Try it starts at the bottom: ⇆ moves it for that Try it only (dock-panel.js's `remember`).
  The Petri net's hint line ("Click an enabled transition…") is now its transitions' tip while it is tried out, and the
  Help's.
  docs/UI-GUIDELINES.md states the rules; test/ui/try-panel.test.js checks them in every editor and in Portuguese.
