In detail:

- **A circuit with an SN74LV8154 converts to a schematic (#9932):** its outputs are on while any of their enables is, and its
  module reads those enables: the conversion took them all as needed and stopped with an error. The 4033, 4060, 74293 and
  74LV8154 converted are compared with their circuits by simulation, in VHDL and in Verilog.
