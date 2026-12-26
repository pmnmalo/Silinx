In short:

- **Silinx HLS: a local array of `hls::vector` is read and written a whole vector at a time**, not an element, where that takes
  fewer cycles: 32 vectors of 16 `int` pass through one in 98 cycles, not 1058. AMD's `using_vectors` example takes 356, not 4210.

In detail:

- **A local array of `hls::vector` (#2454)**, of any element type, is one memory of whole vectors when the design made so takes a
  tenth fewer cycles, with no longer path in a cycle and no more than half as many LUTs again. Its loops then start an iteration a
  cycle, as asked, and the messages of an II of 16 or of inner loops not unrolled are gone. It may take more block RAMs, so with a
  device chosen it is made so only up to half the device's block RAMs, LUTs and registers, or where it takes no more than by its
  elements; View C Synthesis Report says when it is not, in Portuguese too. The rest of the project is not counted. One over 1024
  bits a vector, named by an `ARRAY_PARTITION` or an `ARRAY_RESHAPE`, or in a `DATAFLOW` region stays by its elements.
- **The shortest latency of a pipelined loop that accesses memories a state at a time (#11146)** counts its iterations: the report
  said 5 to 1029 cycles of a design that always takes 1029.
