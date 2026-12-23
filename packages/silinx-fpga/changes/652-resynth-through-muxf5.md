In short:

- **Faster short control paths on the Spartan-3 at Optimization Speed:** some designs lose a level of logic on their critical path.

In detail:

- **The critical LUTs' resynthesis reads through the MUXF5s (#652):** a cone with a wide multiplexer in it had no shallower form,
  its output taken as a signal that arrives late (spi-fpga-slave's enable, by way of its ready signal). The netlist
  delivered, at Speed and at Fast, now has its critical LUTs made shallower once more with the MUXF5s read as functions
  (`muxf5Result`, `synth-open-resynth.js`; `depth.muxf5`), kept by `DEPTH_RULE`. It is the last step, so it changes no choice
  between Speed's candidates. spi-fpga-slave at Speed: its enable 3 -> 2 levels, 21 -> 22 LUTs, 12.9 % faster routed (ten seeds).
