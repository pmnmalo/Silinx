In short:

- **Pins changed in a constraints file stay as you left them:** opening a project of the examples regs-zynq, uart-zynq or gpio-zynq
  could write the example's own pins back over them.

In detail:

- **Pins left on an FPGA's part no longer written over its constraints file's (#10178):** a part that names its constraints
  file has that file's pins; the older ones on the part are taken off as the project opens, and the console names those
  that differ. The benches of regs-zynq, uart-zynq and gpio-zynq, which had them, no
  longer do.
- **A device alone on its bench has its older pins moved too (#10178):** pins on its part with no constraints file named are
  put in its file and the file named, as on a bench of several devices; its build failed without them.
