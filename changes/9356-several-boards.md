In short:

- **Two boards of the same kind connected:** *Configure Target Device* no longer programs the first one it finds without saying
  so. It lists the ones it sees and asks you to connect only the board to program.

In detail:

- **Programming refused when the board is not told apart (#9356):** *Configure Target Device*, the PROM's and the EDGE Spartan 6
  SPI flash's operations and the MCP's `program_board` (with no `device`) and `program_prom` refuse, before anything is sent,
  when several connected devices could be the one the programmer takes, for every FPGA board programmed from the local server
  (the Nexus boards' rule until now, #9212). What counts is each programmer's own choice (`server/several-boards.js`):
  openFPGALoader's by its cable's USB id, xc3sprog's by its cable's id and product name, djtgcfg's by the board's name (a Nexys2
  beside a Basys2 is still programmed), adepttool's any Adept board, iMPACT's its Platform Cable or the board's own USB. With one
  board, or one already picked, nothing changes. Checked with stand-in programmers, not on real boards.
