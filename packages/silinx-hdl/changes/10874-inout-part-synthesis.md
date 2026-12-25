In detail:

- **An `inout` on a part of a signal in the synthesis (#10874):** the two copies the simulation makes of it, one each way (#4360), are written as one
  connection; they stopped the synthesis with "expression 'resx' not supported by synthesis".
