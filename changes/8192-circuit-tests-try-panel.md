In detail:

- **The Circuit editor's UI tests with Try it's panel at the bottom (#8192):** since #8138 the panel covers the bottom
  of a view fitted before Try it (no zoom to fit, the maintainer's rule), so the buzzer, HC-SR04, DHT11, stepper, SD
  card, oscilloscope, scope panel, 74280, KiCad parts and #7867 tests clicked the panel, not the part: they fit the view
  once Try it runs (the KiCad parts' test again once it stops, the side panels back). #5365's test asserts the Parts
  panel collapsed and inert while trying it, where it clicked one of its parts.
