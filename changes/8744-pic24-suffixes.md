In short:

- **PIC24 assembly:** a suffix an instruction does not take (`add.q`, `swap.s`) is now an error, as XC16 says
  (`Invalid mnemonic`), instead of being dropped; `push.s,` no longer fails with a JavaScript error.

In detail:

- **The PIC24 assembler checks each mnemonic's suffixes as xc16-as does (#8744):** silinx-pic24's assembler refuses a
  suffix the mnemonic does not take with xc16-as's `Invalid mnemonic: 'add.q'`, and one its form does not take (`btst.w
  w1, #4`, `push.w 0x800`, `mov.d w2, w5`); the mnemonic ends at a space or a comma, as in xc16-as (`add.b, w1, w2, w3`
  taken, `push.s, w3` an operand too many, `push.s ,` refused). Every form of the oracle's every-form.s with every suffix
  checked against xc16-as 2.10's verdicts.
