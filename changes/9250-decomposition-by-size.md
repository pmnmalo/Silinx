In detail:

- Research: LUT circuits rebuilt from their truth tables, the strategy chosen by the circuit's size (#9250, the
  research line #6091): `scripts/lut-decompose.mjs` takes the EPFL suite's cavlc from 114 to 69 6-LUTs and int2float
  from 43 to 31. On Silinx's twelve examples (`scripts/lut-decompose-examples.mjs`) it saves 1.1 % of the 4-LUTs, often
  with more logic levels, so the synthesis is unchanged. The review's logic section reports it.
