In short:

- **Check Constraints with several devices:** each device's file is checked against its own top module. Two devices whose
  tops have the same name no longer give errors on correct files.

In detail:

- **A device's constraints file is checked against its own top (#11532):** with two tops of one name, one device's file was read
  against the other's ports ("NET "a" does not exist in the top module"): the interface's check, the live one, its
  completion, I/O Pin Planning's and the MCP's `check_constraints`.
- **Set as Top Module of a bench's module, moved into the device asked, makes it that device's top (#11308):** when another
  device had a module of the same name, the other device's was set, or none.
