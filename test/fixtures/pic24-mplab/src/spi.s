; Silinx's PIC24 oracle program (#5483, #5481): SPI1 as a master in 8-bit mode at its fastest clock (SPI1BRGL 0); a
; byte sent, SPITBF and SPIRBF followed, the byte received (SDI1 not connected) read. Copyright 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    clr SPI1BRGL
    mov #0x8020, w0                 ; SPIEN, MSTEN
    mov w0, SPI1CON1L
    bclr IFS0, #9                   ; SPI1IF
    mov #0x5a, w0
    mov w0, SPI1BUFL
    mov SPI1STATL, w1
1:  btss SPI1STATL, #0              ; SPIRBF
    bra 1b
    mov SPI1STATL, w2
    mov SPI1BUFL, w3
    mov SPI1STATL, w4
    clr SPI1CON1L
_done:
    bra _done
