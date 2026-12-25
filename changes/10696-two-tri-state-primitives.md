In short:

- **Two output buffers on one net are refused**: two `OBUFT`s, or an `OBUFT` and an `OBUF`, on the same net are an error with both instances' lines, as in ISE.
  On an ECP5 or a MachXO2 such a design was built with a wrong bitstream, which on the ECP5 drove pins that the design never named: a fault corrected, for the
  board's sake. Write the bus in the language, `assign y = en ? 1'bz : a;` for each driver.

In detail:

- **Primitives that drive one net twice (#10696):** the "Multi-source" error is said of instances of primitives too, whatever their order, at their lines in the design's source;
  it was lost when the second driver was in Silinx's model of a primitive. Two primitives with an output enable on one net are refused in every family: the ECP5's and
  the MachXO2's build put them on pads of their own. A pull, an `IOBUF` read by the design and the primitives of a test bench are no second driver. Translate's "net … has two
  drivers" names the net, no longer "null".
