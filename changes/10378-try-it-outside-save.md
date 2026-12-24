In short:

- **Try it after a save in another editor:** Try it pressed right after a source is saved in an editor outside Silinx runs
  the source just saved, once, and no longer says that an up-to-date netlist model is the one before.

In detail:

- **A source saved by another program and Try it pressed at once (#10378):** Try it reads the project's sources and drawings
  first, together with its check of the drawings, and the project again when one is not as the page has it. The page is told of such a change up to half a second later: Try
  it ran the source of before, then again with the change (its boards' switches off again), and on a netlist model, made
  with the change, warned that "the model tried is the one before". A change saved once it runs is one, as before.
