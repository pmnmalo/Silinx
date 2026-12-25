In short:

- **One FPGA on the bench is built from its own module:** with a module of the same name in the bench's own sources, the
  board could get the bench's, with no warning.

In detail:

- **One FPGA alone with a module of a name the bench has too (#10562):** Synthesize and Simulate compiled both files and kept
  the one read last, while Try it ran the device's. The device's folder's module is now the one taken, then the Library's,
  then the bench's, as with several devices (#10308): in the build, on the server and in the browser, in the simulation,
  Check Syntax (which no longer says "redefined"), I/O Pin Planning, Capture on Board, Change Device, the modules a
  schematic sees and the grading of an exercise. A test bench of the bench's
  own runs the bench's module of the name, whichever was written last, with several devices too.
