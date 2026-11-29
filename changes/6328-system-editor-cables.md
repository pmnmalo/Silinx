In short:

- The System editor draws a bench's communication cables as its links: selected, a cable shows its ends and opens its
  bench, where it is edited.

In detail:

- **The System editor draws the benches' cables (#6328's fourth step, the assembly model's phase 3):** its links are
  the System's own and its benches' cables (web/js/system-draw.js, `cables` of web/js/system-open.js: core/circuit-cables.js
  benchLinks), a cable a link of class `cable` (thicker), its status line's count with them. Selected, its Properties
  say its kind and ends and have Open Bench; Delete says it is its bench's (`c1 is a cable of the bench
  bench/bench.circ.json: delete it there`), nothing removed: the System's own document gets no link of a cable. Tests:
  the UI test system-cables-sim (Portuguese).
