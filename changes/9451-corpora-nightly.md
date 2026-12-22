In detail:

- **The corpora and the compilers' tests that no workflow ran (#9451, #9444):** the nightly takes the committed schematics
  to a bitstream on each Spartan-3E (their other stages are unit tests), the public Petri nets, and the HLS corpus, in
  four parts, when the HLS or the simulator changed; the ISE runner's compiler tests take New Source's PIC24 programs and
  the server's builds by the real XC16 and arm-none-eabi-gcc.
