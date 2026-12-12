In short:

- **The console in the bench's words:** the lines of Build, Implement, Program, View Memory Report and the bench's
  checks name a device by its label (`uno: programmed.`, `ERROR: fpga: …`) and say "on the bench", no longer "System
  node uno" or "in the System".

In detail:

- **The bench's messages without the System (#7925, phase B):** a device's console lines start with its label
  (`System node uno: …` before); a device or a cable that is not there is `no device 'x' on the bench` and `no cable 'x'
  on the bench`; a device's Design Summary is `<label> Device Status`, its file `Bench File:`; the Processes tree's row is
  `<name> (bench)`; Build Plan, Build All, Program All, the firmware's compilers, the PS program's, the serial monitor's
  and the MCP's refusals say the bench and its devices; Check Bench's warning of a Zynq with no PS program says Simulate and Try it (no longer Emulate); the Portuguese follows. The System document's own messages,
  read only to migrate a project of before, keep its name.
