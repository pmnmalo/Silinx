In short:

- **Circuit editor:** a drawing opened and closed again (the bench's too) no longer keeps its memory.

In detail:

- The circuit editor's close lets go of the subscriptions its mount made and its Parts panel's (the interface's language,
  a board's drawing loaded, the thumbnails' IntersectionObserver), #8510: each was dropped only when it next fired, so every
  closed drawing was kept whole (blinky-fpga's bench: about 5,200 DOM nodes, 1,700 listeners and 180 KB per open and
  close). `test/ui/memory.test.js` opens and closes the bench's drawing.
