In detail:

- **The wave configuration's UI test as the status line is now (#9066):** with no marker the simulation's status line has
  no delta field (#8953), which `test/ui/sim-wcfg.test.js` still expected, empty; it now expects none, and the markers'
  delta shown once a configuration with markers is loaded.
