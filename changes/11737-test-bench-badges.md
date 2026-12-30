In short:

- **Every test bench in the Simulation tab has its `[Waveform]` and language badges,** not only the one simulated: a click shows
  its waveform, simulating it if needed, or opens its file.

In detail:

- **The test benches' badges (#11737).** Each test bench's row has `[Waveform]` and its HDL's badge, selected or not, simulated or
  not, in a single device, under each of several devices, on the bench and in the Library. `[Waveform]` does what the row's
  run does; the language's opens the file of the row's own place. Only the open simulation's row had them.
