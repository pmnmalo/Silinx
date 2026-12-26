In detail:

- **An instantiated `OBUF` and `IBUF` on one pin (#11002)** build with the Silinx toolchain on the Spartan-3E, as a bidirectional pad that is always on, as ISE makes it: they stopped in
  Place & Route. An `IBUF` beside an `IOBUF` is an error at the `IBUF`'s line that says to read the `IOBUF`'s `O`, in Portuguese too; it stopped with "the routing check failed".
