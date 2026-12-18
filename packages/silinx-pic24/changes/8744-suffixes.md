In detail:

- **The assembler checks each mnemonic's suffixes as xc16-as does (#8744):** a suffix the mnemonic does not take
  (`add.q`, `swap.s`, `daw` without `.b`, `div` without its kind, `se.b`, `push.b`) was dropped and the instruction built
  without it: it is now xc16-as's error, `Invalid mnemonic: 'add.q' (ADD takes no suffix, .B or .W)`. A suffix the mnemonic
  takes but its form does not is refused too: BTST / BTSTS .B or .W on a Ws, BTSC / BTSS .B on a Ws, PUSH.W / POP.W of a
  file register, and MOV.D / PUSH.D / POP.D with an odd register. The mnemonic ends at a space or a comma, as in xc16-as:
  `add.b, w1, w2, w3` and `push.s,` are taken, `push.s, w3` is an operand too many, and a comma after a space or a second
  one (`push.s ,`, `nop,,`) is ``rest of line ignored; first ignored character is `,'`` (`push.s,` failed before with a
  JavaScript error). Every form of every-form.s with every suffix, and with a comma after its mnemonic, checked against
  xc16-as 2.10's verdicts.
