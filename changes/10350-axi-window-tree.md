In short:

- **C synthesis: a much shorter path in an AXI master with long bursts:** a function that reads and writes an `m_axi` array
  with `max_read_burst_length=256` had a path nine times longer than a 100 MHz clock allows.

In detail:

- **Silinx HLS: an `m_axi` master's read window chosen by a tree (#10350):** which bytes of a beat a write of the function has
  changed was read through a chain of one multiplexer a beat of the window, 256 of them with `max_read_burst_length=256`;
  it is a tree now, a level a bit of the beat's place. The same function, the same cycles.
