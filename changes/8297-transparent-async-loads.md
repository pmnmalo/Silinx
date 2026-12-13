In short:

- **Circuits**: an asynchronous parallel load is transparent, as on the chip: the outputs follow the data inputs while the
  load is held (the 4021, 74165, 74190–74193, 74196, 74197, 4029 and 4510).

In detail:

- **Transparent asynchronous loads (#8297):** the models of the 4021 (P/S = 1), 74165 (SH/LD̅ = 0), 74190, 74191, 74192,
  74193 (LOAD̅ = 0), 74196, 74197 (CT/LOAD̅ = 0), and the 4029's and 4510's PE took the data only as the load started; Try it
  and the circuit's VHDL now follow the data while it is held (its data in the process's sensitivity). Verilog's edges take
  the data as the load starts, as before. Their function tables give the load as a level, checked against the models
  (`core/ic-tables-counters.js`, `core/ic-tables-registers.js`).
