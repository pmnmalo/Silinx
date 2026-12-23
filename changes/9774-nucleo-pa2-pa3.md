In short:

- **Nucleo-F401RE:** a wire on PA2 or PA3 gives a warning: as shipped, they reach only the ST-LINK's serial port.

In detail:

- **A warning on the Nucleo's PA2 and PA3 wired on CN10 (#9774):** on the board as shipped they reach only its ST-LINK's serial
  port (ST's UM1724, 7.10): the solder bridges SB62 and SB63 are to be closed, and SB13 and SB14 opened, for them to reach the
  header. Once a pin, in Check Circuit, Check Bench and the MCP server; they stay wireable, and simulated as before.
