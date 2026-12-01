In detail:

- **verilog-axis-fifo's memory a RAM for XST in the comparison with ISE (#6835):** XST built axis_fifo's 64 × 9 memory as
  576 flip-flops (Xst:738: 464 to 479 slices, against the Silinx toolchain's 19 and a block RAM). The memory is written
  four times, under different conditions, in the block of the FIFO's pointers and flags. The comparison's projects
  now write it in XST's RAM template (`memoryWritesForXst`, `test/designs-corpus/xst-verilog.mjs`): the writes in a
  block of their own, `if (we) mem[a] <= d`, their enable from a combinational copy of the block's conditions; the
  rewritten design is proved equivalent to the original. XST now makes it a RAM: 20 to 23 slices. Tests:
  designs-corpus-xst (a FIFO with conditional writes and a reset, proved equivalent and simulated; the blocks the
  rewrite leaves alone).
