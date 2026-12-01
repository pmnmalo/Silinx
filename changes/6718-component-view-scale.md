In short:

- **The component view's blocks as large as their boards:** each block fills its board's place on the bench, its text
  with it, so Fit shows them readable; its status line says "2 components · 1 link".

In detail:

- **The component view's blocks scaled to their parts (#6718, part of #6590):** a block was drawn at a fixed size where
  its part's origin is, so Fit, keeping the bench's spacing, showed small blocks (uart-avr at 62%). Each block is now
  drawn over its part's footprint (its definition's size, turned as the part is), scaled to it as far as its aspect lets
  it, its text and ports with it, never smaller than before; its lines keep their thickness and its text is never
  outlined when selected; a link's label scaled with its blocks as far as the gap between them holds it (web/js/
  circuit-components.js, web/css/circuit-editor.css). Its status line's counts singular or plural ("1 link", "2 other
  parts"), in Portuguese too. Tests: circuit-components (the blocks' places and scales against their parts' sizes, the
  counts), UI circuit-components (a block as wide on the screen as its board); the docs' system-bench image made again.
