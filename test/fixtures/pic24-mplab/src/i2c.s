; Silinx's PIC24 oracle program (#5483, #5481): I2C1 as a master: a start condition, an address byte sent (no slave:
; its NACK), a stop condition; SEN, TRSTAT, ACKSTAT, PEN and the master's flag (MI2C1IF) followed. Copyright 2026
; Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    mov #4, w0
    mov w0, I2C1BRG
    mov #0x8000, w0                 ; I2CEN
    mov w0, I2C1CONL
    bclr IFS1, #1                   ; MI2C1IF
    bset I2C1CONL, #0               ; SEN
1:  btsc I2C1CONL, #0
    bra 1b
    mov I2C1STAT, w1
    mov #0xa0, w0
    mov w0, I2C1TRN
    mov I2C1STAT, w2
2:  btsc I2C1STAT, #14              ; TRSTAT
    bra 2b
    mov I2C1STAT, w3
    bset I2C1CONL, #2               ; PEN
3:  btsc I2C1CONL, #2
    bra 3b
    mov I2C1STAT, w4
    mov IFS1, w5
    clr I2C1CONL
_done:
    bra _done
