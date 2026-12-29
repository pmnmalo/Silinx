In short:

- **A pin read beside its instantiated pad cell** builds on every family placed by nextpnr but the Cyclone V.

In detail:

- **`scriptSynthesis`'s `pads` (#10899, #10787)**: the family's pad cells (`pad-cells.js`), with which `pad-readers.js`'s step, the Spartans' until now, corrects the netlist before nextpnr; the
  result's `pads` lists what it changed. An input buffer's pin with another reader is an error with its line.
- **`pad-port.js` (#11529)**: of several ports on a pad cell's net, the one that is its pin, found in the design's text; an error when it cannot be known.
