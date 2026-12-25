In short:

- **A VHDL component's own defaults count:** a generic that the instance does not map took the entity's default, not the component's. A
  design whose component gives another default than its entity gives different results now, those of the other tools.

In detail:

- **A generic not mapped takes the component's default (#10893),** as in XST, in the simulation, the synthesis and the checks; the component
  may be the architecture's or a package's. The translation to Verilog and *Convert to Schematic*, which have no component, write
  the generic in the instance. A generic that the component names with no default, and the instance does not map, is an error, as in XST,
  whatever its entity gives.
