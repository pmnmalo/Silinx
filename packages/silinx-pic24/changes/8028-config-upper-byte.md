In detail:

- **A configuration word's upper byte 0x00, as XC16's (#8028):** the assembler's `config` directive wrote a word's upper
  byte as the erased word's 0xff (`config __FWDT, FWDTEN_OFF` 0xffff9f, `config __FICD, JTAGEN_OFF` 0xffffdf), where
  xc16-as writes the word as a `.word`, its upper byte 0x00 (0x00ff9f, 0x00ffdf: the ISE runner's nightly against the
  real XC16). Every word the directive sets now starts from 0x00ffff; a word it does not set stays out of the `.hex`
  (erased), and the emulator reads the settings as before.
