In detail:

- **A chip's own row in the devices' registry (#9232):** a microcontroller's board takes its languages, its sources, its
  builds and its programmers by its kind, `mcuKind`: its architecture, or its chip's when the registry gives the chip a row
  of its own in its architecture's (`core/device-classes.js` `chips`). No chip has one yet: no change in what Silinx does.
