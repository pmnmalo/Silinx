In detail:

- **The open back ends' parts and steps in the light entry (#6056):** `ICE40_PARTS`, `ICE40_STEPS`, `ECP5_*`, `GOWIN_*`
  (with `GOWIN_DEVICES`), `GATEMATE_*`, `MISTRAL_*`, `XC7_STEPS` move as they are to a data module, `open-flow-steps.js`,
  which the back ends and the index re-export; `parts.js` (the package's light entry) exports them and `scriptTopError`,
  so an interface reads them without loading the toolchain. No change of behaviour.
