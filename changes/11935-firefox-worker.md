In short:

- **Firefox, with Silinx on your computer:** Try it of a C function works again (Firefox 162 refused to start what builds it).

In detail:

- **The toolchain's worker starts in Firefox 162 on the local server's page (#11935):** SystemVerilog's interfaces' background load
  (`verilog/sv-interfaces-lazy.js`) waits until the modules being evaluated are, which Firefox refused with "module record has unexpected
  status". Try it of a C function of an STM32, an Arduino Uno R4, a Raspberry Pi Pico or an ESP32-C3 failed for it. The published edition,
  whose worker is one script, was right. The browsers' tests start that worker too.
