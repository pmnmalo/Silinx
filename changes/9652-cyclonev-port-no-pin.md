In short:

- Cyclone V with the Silinx toolchain: ports with no pin are named in one error, with what to do, instead of a warning that they are placed anywhere.

In detail:

- Cyclone V: Place & Route said of a port with no pin that nextpnr places it anywhere, then nextpnr-mistral stopped on it, naming its
  buffer. It is now an error before nextpnr-mistral runs, naming every port with no pin, the ones the design does not use too
  (nextpnr-mistral stops on those as well), and saying to give each its pin in the QSF or I/O Pin Planning (#9652).
