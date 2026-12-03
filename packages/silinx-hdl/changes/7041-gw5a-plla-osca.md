In detail:

- **The GW5A's PLLA and OSCA simulation models (part of #7041):** src/gowin-prims.js: the PLLA (every CLKOUTn at FCLKIN /
  IDIV_SEL x FBDIV_SEL x MDIV_SEL / ODIVn_SEL, half high, re-aligned to CLKIN's rising edges, an output whose CLKOUTn_EN is
  "FALSE" low, each on by default as gowin_pack writes it; LOCK at CLKIN's third rising edge, RESET and PLLPWD restart it; its
  phases, fractional dividers and external feedback not modelled, a warning) and the OSCA (210 MHz / FREQ_DIV, OSCEN), from
  Verilog and from VHDL (`library gw5a`).
