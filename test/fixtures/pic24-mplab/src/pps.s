; Silinx's PIC24 oracle program (#5483, #5481): the peripheral pin select. IOLOCK unlocked by OSCCON's sequence, U1TX
; mapped to RP17 (RPOR8) and U1RX from RP10 (RPINR18), locked again, then a write refused while locked. Copyright
; 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    mov #OSCCON, w1
    mov #0x46, w2
    mov #0x57, w3
    mov.b w2, [w1]
    mov.b w3, [w1]
    bclr OSCCON, #6                 ; IOLOCK off
    mov #0x0300, w0                 ; RP17R = 3 (U1TX)
    mov w0, RPOR8
    mov #10, w0                     ; U1RXR = RP10
    mov w0, RPINR18
    mov RPOR8, w4
    mov RPINR18, w5
    mov.b w2, [w1]
    mov.b w3, [w1]
    bset OSCCON, #6                 ; IOLOCK on
    clr RPOR8                       ; refused
    mov RPOR8, w6
    mov OSCCON, w7
_done:
    bra _done
