In detail:

- **The tablet long-press UI test touches the button once it is there to touch (#8325):** test/ui/emulator-parts.test.js
  measured the push button as soon as Try it ran, then sent the touch. It now waits until the button is what lies under its
  centre, at a place that has held between two polls, and until a frame has been drawn since, because the browser hit-tests
  a touch against its last frame.
