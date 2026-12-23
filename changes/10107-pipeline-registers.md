In short:

- **Silinx HLS:** a pipeline with a II over 1 keeps far fewer registers: half those of the corpus's designs it touches, their cycles the same.

In detail:

- **The registers between a pipeline's stages (#10107):** a value read several stages after it is made was copied into a register at every stage,
  whatever the II. It is held in one register for each II stages it crosses, and a value widened is kept at its narrow width. A loop of
  three 64-bit divisions by a variable (II=64, 64 stages) keeps 7,903 register bits, not 153,070. In the HLS corpus 15 of the 73 designs
  change: 187,923 bits, not 373,471, their cycles, II and warnings the same.
