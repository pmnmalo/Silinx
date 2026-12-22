In short:

- **Silinx HLS:** a negative constant divided by a variable (`-100 / b`), and what comes after a `break` or a `continue`
  in a loop (a `switch`, a `while`), now make the hardware the C describes.

In detail:

- **A negative constant divided by a variable (#9380):** `-100 / b` and `-100 % b` gave wrong results in the generated
  VHDL and Verilog (3681400554 for `-100 / 7`): the constant was taken as unsigned.
