In short:

- Schematics laid out automatically have fewer crossing wires at their bus joins, and a bus's name is no longer written
  under a wire that crosses it.

In detail:

- **The layout of generated schematics (#9847):** a bus join whose inputs come from one symbol in the other order (a decoder's
  outputs from D0 down) is turned upside down where a schematic is laid out automatically (Convert to Schematic, View RTL
  Schematic, Rearrange Schematic): `blinky-circuit`'s, converted, goes from 33 crossings to 5. A bus's name, in every
  schematic, is written over the first part of its wire that no other wire goes through; with none, the wire at the bus's
  own marker goes without it. Only the text moves: the symbols and wires of a drawing stay where they are.
