In short:

- **The XADC on the compiled engine:** a 7-series design that reads its XADC now runs in Try it on the compiled engine,
  the default one, with no fallback to the slower event-driven engine and no warning. Its Analog inputs box (the die
  temperature, VP / VN, VAUX0..15) works on both engines, as does `try_it`'s `xadc` control.

In detail:

- **A model of the XADC in the compiled engine (#9252, part of #5385):** `core/compiled-prims-xadc.js` writes the event-driven
  engine's model again in Verilog: its DRP, UG480's codes, a conversion every 26 ADCCLK cycles, the sequencer's modes,
  EOC / EOS / BUSY / CHANNEL. Its analog values are kept registers of the netlist, which a run sets with `CompiledSim.poke`
  (`model.pokes`; `xadcNets` finds each XADC's), kept through a power cycle. `test/compiled-xadc.test.js` compares it with
  the event-driven model cycle by cycle, every net, the sequencer's modes, the DRP's reads and writes, RESET, the inputs
  moved while it runs, the XADC Wizard's module in VHDL and in Verilog.
- **The Silinx toolchain refuses an XADC design at Place & Route (#9252):** the 7-series bit database and nextpnr's chip
  databases have no XADC site, so the step says so and names the cell, before nextpnr is looked for; such a design is
  implemented by Vivado.
