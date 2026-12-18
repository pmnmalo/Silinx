In short:

- **An oscilloscope on a cabled input:** a probe on the bench can read a board's input that a cable drives, such as an
  FPGA's UART RX cabled to a terminal or another board: Check Bench no longer refuses it, and Try it shows the bits the
  cable sends.

In detail:

- **A net of meters and probes reads its board's pin (#8844):** a board's pin whose net on the bench holds only meters
  and probes (an oscilloscope, a voltmeter, a logic probe) is read, never driven, by the circuit: the bench's plan feeds
  it from what drives the pin (a cable's other end, else a processor's pin itself), and Check Bench no longer counts it as
  a second driver of a pin a cable drives.
