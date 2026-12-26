; Silinx's PIC32 oracle program (#10976): the parallel port, master: a write, a read, BUSY, the address's step.
; Copyright 2026 Pedro Maló, MIT.
watch PMCON PMMODE PMADDR IFS1
put PMMODE, 0x0A45
put PMAEN, 0x0003
put PMCON, 0x8303
put PMADDR, 1
put PMDIN, 0x5A
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP

get t0, PMDIN
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP

get t0, PMMODE
done: BEQ zero, zero, done
NOP
