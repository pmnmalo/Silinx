In detail:

- **Verilog: a real given to a register, a net, an argument or a parameter narrower than 64 bits (#11973)** is rounded to an integer and cut to
  its width: `q = 255.5` in 8 bits is 0, where `q` kept 64 bits and was printed as 256. `$realtobits` and `$bitstoreal` convert the real's
  own 64 bits, where the first gave a rounded integer. Test: verilog-real-to-bits.
