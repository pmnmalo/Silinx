In detail:

- **The trap vectors' names as XC16's (#7981, #5937):** `__NVMError` is the general hardware trap's vector (0x008) and
  `__GeneralError` the general software trap's (0x010), as XC16's p24FJ1024GB610.gld names them (the ISE runner's
  nightly against the real XC16); they were the other way round, so a program's handler of either went to the other
  trap's vector.
