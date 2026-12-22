In detail:

- **@silinx/nextpnr-mistral 0.2.0 (#9218, #9219):** built on DeanoC/mistral's Mistral, whose LAB and MLAB clock fields are put
  right (Ravenslofty/mistral#24, latent in the Silinx toolchain's designs); it also places Quartus's `altera_pll` on the
  5CSEBA6U23I7, which the flow takes from #9219's next phase. `nextpnr-mistral-io.js`'s `PINNED` follows DeanoC/mistral.
