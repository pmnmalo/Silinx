In detail:

- **The co-simulation of a function with no output (#10060):** a combinational C function with no output, as `void none(uint8_t a) { }`,
  stopped the co-simulation with an error of its own test bench ("unexpected ')' in expression"). Its calls are now made, with nothing
  to compare.
