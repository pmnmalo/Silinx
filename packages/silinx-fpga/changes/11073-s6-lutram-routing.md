In short:

- **Spartan-6:** a design with LUT RAMs is usually a little faster: Place & Route counts the RAMs' delays when it routes.

In detail:

- **nextpnr routes with the LUT RAMs' delays on the Spartan-6 (part of #11073).** Their slices were given to it without any delay but the
  clock's, since the delays were not measured ones (#9905); they are since #10450. Measured before and after on 14 designs with LUT RAMs,
  33 cases of a design on a board, 2 to 15 seeds each: the minimum period is 2.7 % shorter on average, from 13 % shorter to 2.5 % longer;
  on the best of the first three seeds, as the flow keeps, 1.3 % shorter (17 cases shorter, 11 the same, 5 longer, by up to 9.5 %). All route, and the
  step that moves the critical connections to faster pins (#10332) takes a quarter less time. A design without LUT RAMs or shift registers gives
  nextpnr the same input as before. The placement does not count them yet: it is the engine's.
  Tests: s6-timing-flow.
