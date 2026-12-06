In short:
- New Source asks a source's Language only for a device, listing its languages; a source of the bench or of the Library has none: a module takes its device's language when it is part of one.

In detail:
- New Source's Language (#7483): its File Name and Location page shows the Language field only for a device's source (an FPGA's: the project's Preferred Language, VHDL-93, VHDL-2008, Verilog), and keeps a drawing's choice only then; the bench's sources (the root's src/) and the Library's (lib/) have none, their HDL the project's. The MCP's new_source refuses a language for node bench or lib, saying why.
