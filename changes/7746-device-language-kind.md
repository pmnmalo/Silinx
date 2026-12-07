In detail:

- **A node's kind asked by its description (Fixes #7746):** core/preferred-language.js pathDeviceLanguage (#7710) asks whether
  the device's folder is an HDL device's by its kind's languages (core/system-layout.js nodeLangs), not by the kind's name,
  as #6051 asks: test/kind-conditions.test.js, which failed on main, passes again. No change of behaviour (device-vhdl93).
