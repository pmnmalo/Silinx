In short:

- The commands **Simulate Node** and **Program Node** are now **Simulate Device** and **Program Device** (in Portuguese,
  Simular Dispositivo and Programar Dispositivo), and the messages say device, not node.

In detail:

- **Simulate Device and Program Device, and device in every message (#10939):** the two commands of a bench's device have
  these names in the processes, the tooltips, the console, the MCP server's texts, the specification and the guide. Check
  Bench, the bench's edits, a device's build, simulation and programming, and the MCP server's answers say device where they
  said node ("link it to a serial terminal (uno.Serial is an mcu device's)"; `check_drawing`'s "device uno: Arduino Uno, …",
  `project_info`'s `devices:` line). The files' formats, the MCP's argument `node` and the fields of its data are as they were.
- Portuguese: Check Bench's messages on a circuit's board that is not its device's are translated, and a device's kind in
  the bench's messages is too ("de um dispositivo microcontrolador", where it said mcu).
