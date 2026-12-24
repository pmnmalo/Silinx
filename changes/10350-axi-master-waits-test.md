In detail:

- **Silinx HLS: an `m_axi` master tested over a bus that makes it wait (#10350):** twelve loops, in VHDL and in Verilog, over a slave
  that holds back every channel at random and writes a burst only when it answers it: bursts at a 4 KB boundary, a beat short
  of it and a beat past it, a full write buffer, reads of what is still in it, elements narrower than the bus. The memory
  against a model, AXI's rules at each clock edge; and the corpus designs' latency held to the one recorded.
