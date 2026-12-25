In short:

- **A vector connected to a VHDL port of another length is an error,** as in the other tools: `p => v` with 8 bits for a port of
  4 was accepted, and bits were lost with no message.

In detail:

- **The lengths of a VHDL port map are checked (#10048):** a vector longer or shorter than its port, connected whole or in
  parts, and a component whose port has another length than its entity's, are errors, each at its place in the port map with
  the two lengths, its help, and in Portuguese. For an instance of a component, what is connected is measured against the
  component's port, as XST does. The lengths are those of each instance, its generics given. A length that is
  not known has nothing said, and Verilog's connections stay as they are.
- **The types of a primitive's ports are checked (#10048):** a `'0'` given to `DIP` of a `RAMB16_S9`, a vector of one bit, is an
  error, as in ISE.
