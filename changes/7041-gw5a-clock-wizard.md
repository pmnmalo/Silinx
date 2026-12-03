In short:

- **The Clocking Wizard on the Tang Primer 25K:** a module with the GW5A-25A's PLL for the frequencies you ask, up to seven
  outputs.

In detail:

- **The Clocking Wizard's GW5A PLL (#7041):** on the Gowin GW5A-25A, Add Source ▸ Clock Manager (DCM / PLL) ▸ Wizard and
  the MCP's `clock_manager` make a PLLA module (`core/clocking.js` planPlla): up to seven outputs from one VCO frequency, the
  nearest it can to the ones asked (VCO = FCLKIN / IDIV_SEL x MDIV_SEL, from 800 to 1600 MHz; Apicula's limits and charge pump),
  no phase, no IBUFG and no global buffer (nextpnr routes its outputs on the clock network), every divider and output enable
  written (gowin_pack needs them). The wizard is offered on the GW5A-25A alone among the Gowin parts (`core/family-profile.js`
  clockManagerOf). The PLLA and the OSCA simulated (`packages/silinx-hdl/src/gowin-prims.js`: CLKOUTn at its frequency, LOCK
  after three input edges; OSCA 210 MHz / FREQ_DIV), in VHDL (`library gw5a`) and Verilog. Its module, in either language,
  builds on the 25K to Apicula 0.32's `.fs` byte for byte, each output met at its own frequency. English and Portuguese. Tests:
  clocking-gowin, mcp-tangprimer25k, the MCP's other families' refusal, UI clock-wizard.
