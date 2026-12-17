In short:

- **PIC24 assembly:** an instruction given one operand too many (`cp w1, w2, w3`) is now an error, as XC16 says, instead
  of being built with the extra operand ignored.

In detail:

- **The PIC24 assembler refuses an operand too many (#8401):** silinx-pic24's assembler checks that an instruction's form
  reads every operand it is given (`one operand too many, its form takes 2 (xc16-as refuses it)`); every form of the
  oracle's every-form.s with one more operand is refused as xc16-as 2.10 refuses it.
