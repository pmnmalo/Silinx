; Silinx's PIC24 oracle program (#5483, #5481): the oscillator's registers: OSCCON and CLKDIV read at reset, the FRC's
; postscaler (RCDIV) and DOZE changed, the FRC's tuning (OSCTUN). Copyright 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    mov OSCCON, w1
    mov CLKDIV, w2
    mov OSCTUN, w3
    mov #0x0000, w0                 ; RCDIV 8 MHz / 1
    mov w0, CLKDIV
    mov CLKDIV, w4
    mov #0x3100, w0                 ; DOZE 1:8, DOZEN... (a write of its bits)
    mov w0, CLKDIV
    mov CLKDIV, w5
    mov #0x0005, w0
    mov w0, OSCTUN
    mov OSCTUN, w6
    clr CLKDIV
_done:
    bra _done
