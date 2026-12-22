In short:

- A register beside a multiplier that starts at or is reset to a value other than 0 stays in flip-flops on the 7-series and the Spartan-6

In detail:

- **The registers a DSP cannot take (#9416, #9551):** `synth-dsp.js` (`dspSteps`, `DSP_FILES`) runs synth_xilinx's
  `map_dsp` step with `xilinx_dsp` after it, on every cell but the registers with a bit that starts at 1 (Yosys 0.71 stopped
  on an assert when it was not among the bits the DSP takes); an output register reset to a value other than 0, packed and
  reset to 0 before, is split first, its bits reset to 1 (all of them, when it is reset to all ones) left out. The 7-series' synthesis (`XC7.synth`) and the Spartan-6's
  (`s6SynthCommands`) use it; a design with no such register gives the same netlist, byte for byte. A run given
  `s6SynthCommands` needs `DSP_FILES` among its files (`yosysFiles` has them). Tests: synth-dsp, synth-brams-s6, synth-open.
