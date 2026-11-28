In short:

- A project's C, C++, header, assembly, Python, firmware, linker-script and data files have icons of their own, in the
  Design pane and on their tabs, and their rows a tip saying what they are.

In detail:

- **A file's icon and tip by its kind (#6126):** `web/js/file-kind-icons.js` fileKind: a C source's C, C++'s, a
  header's H, a sketch's INO, an assembly's ASM (`.asm`, `.s`, `.S`), a linker script's LD, a Python program's PY, a
  firmware's or a memory image's HEX, a `.mem`'s MEM, a data file's DAT, in the style of the VHD / V / UCF ones
  (web/js/icons.js: the sheet's paper and edge one constant, its colour literals 190 → 180); the row's tip New
  Source's name of the kind (C Source, Assembly, Python Program…; Firmware (Intel HEX), Linker Script, Memory Image,
  Settings File, Data File: in Portuguese too). The Design pane's file rows, an FPGA's flow files (the Design pane's in
  the ISE style interface, the Implementation task's list in the Silinx one) and the document's tab.
