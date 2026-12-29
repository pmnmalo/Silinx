In short:

- **Several devices on the bench:** New Source writes its file's own device in the header, and its test bench is of that
  device's module; a schematic's palette and the editor's Device Primitives offer that device's primitives, no longer a
  Spartan-3E's.

In detail:

- **New Source, the palette and the Device Primitives, on a bench of several devices (#11312):** they read the project's
  device, which such a bench does not have: a Spartan-3E. They take the device whose folder the file goes to, or is in
  (`core/bench-devices.js`, `pathProject`), the MCP's `new_source` too. A file of the bench, or of a Library module whose
  FPGAs differ, or a project with no device, names no device and is offered no device primitives; a Library module's is its
  FPGAs' while they are one device. One device alone is as before.
- **New Source's test bench of a module two devices have (#11287):** it is of the module of the device whose folder it goes
  to, not the last one's, and asks whose when it goes to neither's, as the Test Bench Wizard; the MCP's `new_source` too.
