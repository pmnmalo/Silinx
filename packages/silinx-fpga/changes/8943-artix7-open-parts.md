In detail:

- **The Artix-7's parts of the Silinx toolchain (#8943):** `openFlowDevice` takes only the Artix-7 parts with a bit
  database, the XC7A35T and the XC7A100T (`FAMILY_INFO.artix7.openParts`); the others, the Cmod A7-15T's XC7A15T among
  them, are AMD Vivado's alone, as the Spartan-7's and the Zynq-7000's other parts are.
