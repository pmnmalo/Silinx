In detail:

- **vtr-mkPktMerge's FIFOs a RAM for XST in the comparison with ISE (#7008):** the corpus's model of VTR's
  `dual_port_ram` (`test/designs-corpus/wrappers/vtr_memories.v`) wrote both ports in one clocked block, which XST
  cannot make a RAM: it built mkPktMerge's three 16 × 153 FIFOs as 8151 flip-flops, 5808 slices against the Silinx
  toolchain's 720. The model is now XST's template of a RAM with two write ports, one block per port, read-first as
  before; it is proved equivalent to the old one whenever the two ports do not write the same word at once, which is
  undefined in a block RAM. The Silinx toolchain's synthesis of the design is unchanged. XST now makes the FIFOs 3
  dual-port block RAMs (15 RAMB16s): 355 to 360 slices instead of 5808 to 5812, and 7.9 to 8.3 ns instead of 8.5 to
  12.2 ns. The Silinx toolchain's 720 slices hold the same FIFOs in LUT RAM, as the page's note says. light8080's larger size in ISE
  comes from the design: its microcode ROM has the attribute `rom_style` `"distributed"`, which XST follows and the
  Silinx toolchain does not read yet (#7065). docs/QUALITY.md now says so, for both designs, under *Notes on the designs*. Tests:
  designs-corpus-xst (the two models proved equivalent, and the difference when both ports write the same word),
  quality-page.
