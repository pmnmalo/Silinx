In detail:

- Lower bounds on LUT count (#7478, #6580's phase 5): `scripts/lut-bound.mjs` gives a circuit's K-LUT count a proved lower bound (its distinct non-trivial outputs, a cone's support, the network's pins), from facts proved by simulation (exhaustive up to 16 inputs). The review's logic section reports it: the EPFL suite's adder and ctrl records are proved optimal and dec's within 3%; on LEKO the bounds sit 2.8–7.6× below the known optimum.
