In detail:

- **The comparison with ISE builds nine more corpus designs (#6738):** XST refused their language (Verilog-2005,
  VHDL-2008), which Yosys and Silinx accept. The comparison's projects now carry each source as XST takes it, for both
  flows (`test/designs-corpus/xst-verilog.mjs`, `xst-vhdl.mjs`): `$clog2` as a constant expression (serv,
  verilog-axis-fifo, nandland-spi-verilog), a macro with arguments expanded, the file's `` `ifdef `` resolved (picorv32's
  `` `assert ``), a for loop stepping by a shift as a while loop (verilog-lfsr), an `always @*` reading a memory with
  its other signals as its list (secworks' SHA-1, SHA-256, AES), an out port the architecture reads through a signal
  (nandland-spi-vhdl). A source that needs none is left as it is; the rewritten designs are proved equivalent to the
  originals. Tests: designs-corpus-xst (each rewrite simulated or proved equivalent, the sources it leaves alone).
