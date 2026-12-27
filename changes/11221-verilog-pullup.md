In short:

- **Verilog's `pullup` and `pulldown`** are read and simulated: the pull-up of an I2C bus or of a button in a test bench.

In detail:

- **Verilog's `pullup` and `pulldown` (#11221):** `pullup (sda), (scl);`, with a name or with none, on a bit of a vector, or an array of them on a whole one: a weak 1 or 0, which any driver overrides. They were a syntax error, or "module/entity 'pullup' not found". With a `supply` strength it wins over a strong driver. On a variable, a `reg`, it is an error. The synthesis refuses them, with
  their line: a pin's pull is set in the constraints file.
- The simulation says, once for a module, that the path delays of a `specify` block are not simulated: it ignored them with no message.
- On a `tri0` or a `tri1` net, a weak driver (a `PULLUP`, a VHDL `'H'`) gave `x` against a strong one: the strong one is taken now.
