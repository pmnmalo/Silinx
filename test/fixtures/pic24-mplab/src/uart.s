; Silinx's PIC24 oracle program (#5483, #5481): UART1 at its fastest baud (BRGH, U1BRG 0), U1TX on RP pin through PPS;
; two bytes sent, the transmit buffer's and shift register's flags (UTXBF, TRMT) and U1TXIF followed. Copyright 2026
; Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    clr U1BRG
    mov #0x8008, w0                 ; UARTEN, BRGH
    mov w0, U1MODE
    bset U1STA, #10                 ; UTXEN
    bclr IFS0, #12                  ; U1TXIF
    mov #'S', w0
    mov w0, U1TXREG
    mov #'x', w0
    mov w0, U1TXREG
    mov U1STA, w1
1:  btss U1STA, #8                  ; TRMT: both sent
    bra 1b
    mov U1STA, w2
    mov IFS0, w3
    clr U1MODE
_done:
    bra _done
