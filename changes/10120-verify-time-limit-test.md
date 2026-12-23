In detail:

- **The tests of Verify's time limit no longer depend on the machine's speed (#10120):** a proof stopped after 3 s with no
  clock cycle checked yet, on a slow machine, is a right answer, said in its own words; some cycles checked are proved
  through the MCP tool with a Yosys that stands in.
