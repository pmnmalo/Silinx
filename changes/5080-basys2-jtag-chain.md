In short:
- **The Basys2's JTAG chain in the Program view as the board has it:** the FPGA at position 1 and its XCF02S PROM at
  position 2, as iMPACT numbers them.
In detail:
- **The Basys2's `jtagChain` in TDI→TDO order (#5080):** a real Basys2-250 scanned through the browser's Adept driver
  gives TDI → XC3S250E → XCF02S → TDO; core/boards.js listed the PROM first (the scan's TDO-first order), unlike every
  other board. Programming found its devices by IDCODE, so only the view's positions were swapped. The Nexys2's order,
  FPGA first, waits for a real scan (#6067).
