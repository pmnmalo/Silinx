In detail:

- **The mapping with the wider functions kept for speed by `WIDE_RULE` (#6963):** its extra slices are paid for only by
  its estimated gain beyond DEPTH_RULE's slack (2 %, `credit`). The other candidates keep DEPTH_RULE's bound. On
  itc99-b15 and spi-fpga-slave, that mapping was estimated 9 % faster and routed slower and larger.
