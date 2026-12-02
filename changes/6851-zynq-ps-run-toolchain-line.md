In detail:

- **The OpenOCD line of toolchain_info in the Zynq PS run's test (#6851):** since the toolchains' lines follow it in
  toolchain_info (#6800), the test finds the OpenOCD line by its start rather than reading the last line. Tests:
  zynq-ps-run-server.
