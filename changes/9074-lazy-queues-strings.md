In detail:

- **The start-up's bundle back under its budget (#9074, #5093):** SystemVerilog's dynamic arrays, queues and associative
  arrays (`sv-queue.js`) and a string's methods (`sv-string.js`) load with the classes, off the start-up, as the
  classes, the patterns and the streams do; the eager bundle goes from 3630 KiB to 3620 KiB, its budget unchanged.
  Plain Verilog and VHDL never need them. An associative array's element assignment (`m[k] = v`) stays in the eager
  front end, since every Verilog assignment asks whether it is one. Tests: sv-lazy-queues, boot-size.
