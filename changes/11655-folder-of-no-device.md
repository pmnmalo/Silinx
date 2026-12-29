In detail:

- **Check Bench warns of an FPGA whose top module is in no device's folder (#11655),** on a bench of several devices, as after its folder was renamed outside
  Silinx: it names the file and the folder to put it in. Only the FPGA's build said something, that the top module was not found.
