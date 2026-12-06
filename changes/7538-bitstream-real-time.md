In short:
- The Design Summary's Programming File says when the bitstream was really made, not 2026/01/01 00:00:00.

In detail:
- When a Silinx toolchain bitstream was made (#7538): its .bit header keeps the writers' fixed date (the same bitstream byte for byte from one run to the next, compared with ISE's), and the file's own time is said instead, in local time as bitgen writes it (core/bit-time.js bitMadeTime): the Design Summary's Generated, Configure Target Device's line, the programming and PROM logs, the MCP's bitstream_info; the browser edition's the time its build made it. An ISE bitstream's header date as it is.
