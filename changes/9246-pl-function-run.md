In short:

- **A Zynq board's PL function:** a function of its PS program runs in the programmable logic on the bench, and is built
  into its bitstream.

In detail:

- **A Zynq device's PL function (#9246, step 2, its second part):** a new setting in the device's Properties (the MCP's
  `edit_circuit`), the Silinx HLS source of a function its PS program calls through its registers. Simulate Bench runs the
  function's hardware clock by clock at FCLK0, beside the PS–PL register map or alone, and says a call that had not
  finished when the run ended. Implement builds the function's HDL into Silinx's top, in the local server and in the
  browser, for a Zynq device alone on its bench too. Moving the function itself has no command yet.
