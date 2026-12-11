In detail:

- **A bench's FPGA reads its board as the Board Emulator does (#8051, phase 1a):** its node is compiled with what its
  board shows watched (the LEDs and digits counted cycle by cycle, the LCD's transfers, the serial port's TX, the VGA
  monitor), one module shared by the Board Emulator's compiled board and the System's FPGA node
  (`core/emulate-board-watch.js`); the System's run says an FPGA board's LCD text and serial bytes beside its LEDs and
  digits (`core/system-emu.js` `fpgaShows`), its VGA frame where it is asked for. No pin of its watched for its LEDs any
  more: the scheduler's windows carry only its links' pins.
