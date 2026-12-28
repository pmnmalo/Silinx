In short:

- A Spartan-6 design is built in about 30 % less time, with the same result.

In detail:

- **The Spartan-6's critical connections routed again in an eighth of the time (#11467):** each route is searched towards its pin, by the
  least that is left to it (`fpga/s6/route-bound.js`), instead of everywhere around its net. The result is the same, to the bit. The step
  (#10332) had made a Spartan-6 build take up to twice as long; the twelve examples on four boards, with both Maps, are now built in 1354 s
  instead of 1943.
