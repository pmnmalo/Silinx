In detail:

- **Format 5: a single device's board, device and PS on its bench part (#7892):** an FPGA project with one device on
  its bench keeps its board (the part's type), its device (the board's variant's or the chip's, its speed grade the
  part's `speed` when it is not the device's first) and its Zynq PS's program and clocks (`ps`, `psClocks`) on that part,
  as format 3 did its top, constraints, language and VHDL standard (`core/device-settings.js` DEVICE_FIELDS). They are
  read into the project when silinx.json has them not; a board or a device changed stays in silinx.json (read first)
  until its part is changed too. A project of format 4 has them moved as it opens, its description first, a version of
  it kept as it was. The project's format is 5; an FPGA node's `speed` is kept by the System's normal form.
