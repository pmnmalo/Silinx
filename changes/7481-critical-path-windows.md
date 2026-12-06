In detail:

- Research: exact placement windows on the critical path, against nextpnr on the examples (`scripts/exact-place.mjs --examples … --mode path`): the model's loops through carry chains cut, every round's placement routed by nextpnr and the fastest kept, never slower than nextpnr's; +2 % on average, up to +14 %, in the optimality-gaps report's placement section (#7481).
