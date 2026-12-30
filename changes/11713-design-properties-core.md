In detail:

- Design Properties' steps (a new board's folder, its top's clock and levels, gates-fpga's inverters, its toolchain) are one module of `core/` over a project store, `core/design-target.js`, which the page and the MCP's set_design_properties both use; what they do is as it was (part of #11713).
