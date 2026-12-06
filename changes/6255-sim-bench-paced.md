In short:

- **Simulate Bench redraws its panel once a frame, and holds its run while it is not seen** (another document tab, the
  page hidden), as the System Emulator does with the When hidden setting at Pause.

In detail:

- **Simulate Bench's run paced (#6255):** web/js/system-sim-view.js no longer rebuilds the link inspector's every wire
  (up to 200 bytes each) after each 5 ms slice: the worker's slices run one after another, the panel is redrawn once a
  frame at most (web/js/when-hidden.js nextFrame) and once when the run stops, a wire's section only when its traffic
  changed; the run is held while the view is not seen with the When hidden setting at Pause (watchSeen), on from where
  it was when seen again. The view's `held()` and `stats()` (its slices and redraws). Test: UI system-sim (held while the
  page is hidden, its time still, on when shown; the redraws no more than the slices; the wires' sections kept).
