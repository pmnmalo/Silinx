In detail:

- **The static edition's test follows the routing graphs shipped (#7419):** UI standalone's #487 test listed the
  package's device graphs by name and failed once the EDGE Spartan 6's (xc6slx9tqg144-3, #7364) was added; it now
  expects exactly the `.json.gz` of packages/silinx-fpga/devices/ (the Spartan-3E boards' and the Spartan-6's always
  among them). Tests: UI standalone.
