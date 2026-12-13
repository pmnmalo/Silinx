In detail:

- **Tests read a project with its bench (#7925):** the tests of the project's nodes, the source guard, the processor of a
  C source, a microcontroller chip's node and the benches' assemblies read an example or a project with its bench's
  devices, as it is opened, no longer by the type of project its description said (read only by its migration since
  #7925's phase A): adc-pmod's FPGA alone on its bench a single device, no assembly.
