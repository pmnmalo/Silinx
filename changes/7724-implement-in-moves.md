In short:
- Implement in… moves the chip's module into the device, as Move to ▸ does: no FPGA lists a module its build leaves out.

In detail:
- Implement in… (the Circuit editor's, the MCP's implement_in) of a chip whose module is the bench's or another device's moves it into the device as Move to ▸ does (#7603), an FPGA and a microcontroller alike: its files into the device's folder; one the bench still uses (another chip of it) asked about first, a copy <module>_<device> for the device or the module into the Library, the device listing it (implement_in's keep); a Library module listed by the device, a microcontroller's drawing too. Before, an FPGA listed a bench module its build then said was no Library module (#7724).
