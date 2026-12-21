In short:

- **The oscilloscope on the compiled engine:** an FPGA board's oscilloscope in Try it now works on the compiled engine,
  the default one, as well as the event-driven one. On the compiled engine each channel is sampled after every rising edge of
  the clock.
- **try_it measures an FPGA's signals:** the MCP's `try_it` reads an FPGA board's oscilloscope: `scopes: { basys2: { ch1:
  'an(0)' } }` reports the channel's frequency, period, duty cycle, Vpp and mean at the end of the run.

In detail:

- **Oscilloscope probes in the compiled engine (#9235, #5383):** `compileNetlist`'s `watch.probes` compiles two probes into
  the design's code. Each probe is set on a net while the design runs (`CompiledSim.probe`), without recompiling and kept
  through a reset. It is sampled after each rising edge of the main clock, as the pins are, and each change is recorded
  with its cycle. `CompiledNode.probeWaves` turns the samples into waveforms, so `core/bench-emu-watch.js` `scopeWaves`
  reads an FPGA's channels on both engines. The box's channels are no longer disabled on the compiled engine, and their
  tips say how it samples. A behavioural design's netlist keeps its own signals' names (`prepCommands`' `opt_clean` without
  `-purge`), so the compiled engine's Watch and probes read internal signals too, an alias such as `tick <= cnt(2)` included;
  before, only the ports and a few registers were there. The screen is computed in one place, `core/scope.js`
  `scopeScreen`, for the page and the MCP.
- **try_it's `scopes` on an FPGA (#9235):** `server/mcp-bench-scope.js` handles an FPGA's id in `scopes` (`{ id: { ch1,
  ch2, …settings } }`). The project's channels and settings apply under those given. Recording starts with the run, and
  at its end each channel's measurements go on a line "<id>'s oscilloscope: …" and into `data.scope`.
