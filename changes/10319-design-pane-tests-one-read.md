In detail:

- **The Design pane's UI tests wait for a Library module's uses in one call (#10319):** the tree drawn again has its rows at
  once, and their uses' count and their drag a moment later. Tests that waited for them and then read them in a second call to
  the page failed now and then on a slow machine. Tests: design-modules, module-uses-tops, mcu-drawing-drag.
