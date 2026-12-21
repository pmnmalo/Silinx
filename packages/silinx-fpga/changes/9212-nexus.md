In detail:

- **The Lattice Nexus (#9212):** the CrossLink-NX (`crosslinknx`: LIFCL-17, LIFCL-40) and the Certus-NX (`certusnx`:
  LFD2NX-40), two families of the open flow (`open-flow-nexus.js`): Yosys's `synth_lattice -family lifcl` (`lfd2nx`),
  nextpnr-nexus by router1 into a FASM, prjoxide pack to the `.bit`, through `io.nextpnr.crosslinknx` (`nexusIo`,
  `nextpnrNexusNode`: YoWASP's `@yowasp/nextpnr-nexus`, an optional peer dependency); a port with no pin an error first
  (nextpnr-nexus places none), the clocks asked given as `--freq`, a carry chain's feed-in CIN cut (`nexusCarryIn`); its
  report's utilization and timing. `PDC`, Lattice Radiant's constraints as nextpnr-nexus reads them (`pdc.js`), a format of
  the constraints' registry, and a board's constraints written as a PDC (`boardConstraintsText`, each pin its board's I/O
  standard). `CROSSLINKNX_PARTS`, `CERTUSNX_PARTS`, `NEXUS_SPEEDS`, `NEXUS_STEPS`, `nexusDevice`.
