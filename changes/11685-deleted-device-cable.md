In short:

- **A device deleted from the bench takes its cables with it:** they stayed in the bench's file, and Check Bench then failed.

In detail:

- **A deleted device's cables and MQTT links (#11685)** go with it, by the Design pane's Delete, the Circuit editor's and the MCP's
  `edit_circuit`: named in the question, in the console and in the MCP's answer; one Undo brings the device and them back. The
  other device's interface is free for another cable.
- **A device cut (#11685)** loses its cables too, said in the console, and has them again when it is pasted back, where both ends are
  there and on no other cable; one that cannot be put back is said.
- **A cable left in a bench saved before (#11685)** is listed in the Circuit editor's Properties, with nothing selected, with a Delete.
