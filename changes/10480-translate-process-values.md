In detail:

- **VHDL to Verilog: the values a process declares (#10480)**, its constants' and the initial ones of its variables that are arrays, were left out of the translation with no
  message: they were undefined in the Verilog. They are written now.
