; Silinx's PIC24 oracle program (#5483, #5481): the enhanced parallel master port as the board's LCD uses it: master
; mode, chip select 1's region at EDS 0x020000 (PMCS1BS), reached through the EDS window (DSRPAG and DSWPAG 4); two
; writes (RS 0, then RS 1) and a read, PMCON2's BUSY followed. Copyright 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    mov #0x0200, w0
    mov w0, PMCS1BS
    mov #0x8300, w0                 ; PMPEN, master mode
    mov w0, PMCON1
    mov #4, w0
    mov w0, _DSRPAG
    mov w0, _DSWPAG
    mov #0x8000, w1
    mov.b #0x38, w0
    mov.b w0, [w1]                  ; RS 0
1:  btsc PMCON2, #15                ; BUSY
    bra 1b
    mov PMCON2, w2
    mov.b #0x41, w0
    mov.b w0, [w1+1]                ; RS 1
2:  btsc PMCON2, #15
    bra 2b
    mov.b [w1], w3                  ; a read
3:  btsc PMCON2, #15
    bra 3b
    mov PMCON2, w4
    mov #1, w0
    mov w0, _DSRPAG
    mov w0, _DSWPAG
    clr PMCON1
_done:
    bra _done
