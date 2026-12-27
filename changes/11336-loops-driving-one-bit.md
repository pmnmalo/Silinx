In short:

- **Check Syntax and the synthesis**: two processes whose loops assign the same bits of a signal are an error, "Multi-source", as two that assign it whole. In a design with an `inout` or a `'bz` they built wrong hardware with no error.

In detail:

- **Two loops that assign one bit (#11336):** the check of the nets driven twice works out the bits and the memory's words that each loop assigns, turn by turn, from its bounds, in the tasks and functions that it calls too, and gives the two lines. Two blocks that assign different halves of a vector are built as before. Where a loop's turns
  cannot be worked out nothing is said of it, nor of the loops past the first 50,000 statements followed in a design (500,000 in the build). In the build of the Silinx toolchain two clocked blocks that assign one vector at indices that are not a loop's (a variable's, a task's argument) are refused too: each drives the whole vector there, and the result was constant. Until #11341 that includes two blocks that give one task a constant argument each,
  a correct design: write the bits themselves; and until #11343, two loops one of which leaves the other's bits by a `next` or an `exit` (`continue`, `break`): write an `if`, or the bounds.
- **A function that loops on the module's `integer i`, called in an `always @*` (#11183):** each block that uses `i` has its own, as elsewhere; it was refused as "Multi-source" on `i`, and the simulation of two such blocks stopped at 0 ns with a delta cycle limit.
