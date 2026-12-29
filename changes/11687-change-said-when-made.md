In short:

- **Change… of a device in a followed project** no longer says that the device changed when the change is refused.

In detail:

- **A device's change is said once its bench is written (#11687):** the interface's Change… and the MCP's `change_device` say what
  changes (the device, its interfaces, its cables, its wires) after the bench's file is written. In a project followed live, whose
  bench only its owner writes, the console said "its Digilent Nexys2 the Digilent Basys2 (250) now, where it was", then the refusal,
  with nothing changed: the refusal alone now.
