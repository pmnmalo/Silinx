In short:

- **A circuit converted to a schematic:** *Convert to Schematic*, in a circuit's menu of the Design pane, makes a
  schematic of its logic beside it: the gates of its ICs as gates, its other ICs as symbols, its switches and LEDs as I/O
  markers. The circuit stays as it is.

In detail:

- **Convert to Schematic of a circuit (#3901):** in the menu of its row (the project's, for the bench of a project with no
  device) and the MCP's `convert_drawing` to `schematic`: a gate IC's gates, flip-flops, decoders, multiplexers and adders
  are palette symbols, any other IC a module symbol with its HDL written from its model, a contact, a pull or a floating
  input the level it gives. What is not converted is a warning, and what the logic needs and a schematic cannot say
  refuses the conversion, nothing written. The schematics of the digital `-circuit` examples are proved equivalent to
  their circuits, in VHDL and in Verilog.
