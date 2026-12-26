; Silinx's PIC32 oracle program (#10976): the program's own reset: RSWRST, RCON.
; Copyright 2026 Pedro Maló, MIT.
watch RCON
get t0, RCON
ANDI t1, t0, 0x40
BNE t1, zero, done
NOP
put RCON, 0
put SYSKEY, 0
put SYSKEY, 0xAA996655
put SYSKEY, 0x556699AA
put RSWRSTSET, 1
get t0, RSWRST
NOP
NOP
NOP
NOP
done: BEQ zero, zero, done
NOP
