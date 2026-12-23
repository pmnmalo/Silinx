In short:

- **Silinx HLS: an `m_axi` master reads and writes at the same time**, and asks for the next burst before the loop needs it: a loop that
  copies 40 words over the bus takes 81 cycles, from 152.

In detail:

- **The `m_axi` master's reads and writes at once (part of #2613):** its reads and its writes were one state machine, one burst at a
  time, the module waiting while a buffer was written out. The read and the write channels now run by themselves
  (`core/c-axi-master.js`): the next half of a read buffer asked when the reads come within half a buffer of its end, half a write
  buffer written out while the next writes come, up to four bursts not answered. A read waits for the writes of its beats, and a
  write for a beat on its way, so the C's order stays. The buffers are the same size; about 270 more register bits a bus with a
  read and a write port.
