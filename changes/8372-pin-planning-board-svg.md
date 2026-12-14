In short:
- I/O Pin Planning's Board view draws the board as the bench draws it: the same drawing, the ports at its parts and its connectors' pins.

In detail:
- I/O Pin Planning's Board view on the bench's SVG drawing of the board (`web/js/pinplanner-board.js`: `drawBoard` of `web/js/circuit-draw-board.js`, loaded when the view is first shown): its parts the targets of the ports dragged from the Ports panel, its name under it; the old view's layouts (`emulator-layouts.js`) and its hint line no longer used there (#8372 phase 5).
