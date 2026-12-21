; Silinx's PIC24 oracle program (#5483): interrupts and traps. Timer1's interrupt taken twice; Timer2's flag set by the
; program while the CPU's priority masks it, then taken when the priority drops, after a DISI; an address error trap
; (a word read at an odd address) and its handler's return; Idle (PWRSAV) woken by an interrupt. Copyright 2026
; Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .bss
buf: .space 4
    .text
    .global _main
    .global _done
    .global __T1Interrupt
    .global __T2Interrupt
    .global __AddressError
_main:
    clr w5
    clr w6
    clr w7
    clr TMR1
    mov #20, w0
    mov w0, PR1
    bclr IFS0, #3                   ; T1IF
    bset IEC0, #3                   ; T1IE
    mov #0x8000, w0                 ; TON, Fcy / 1
    mov w0, T1CON
1:  cp w5, #2
    bra ltu, 1b
    pwrsav #1                       ; Idle, woken by Timer1's next interrupt
    clrwdt
    clr T1CON
    bclr IEC0, #3
    mov #0x00e0, w0                 ; the CPU's priority 7: every interrupt masked
    mov w0, SR
    bset IEC0, #7                   ; T2IE
    bset IFS0, #7                   ; T2IF: pending
    nop
    disi #6
    clr SR                          ; priority 0, but DISI holds the interrupt off
    nop
    nop
    nop
    nop
    nop
    nop
    mov #buf+1, w1
    mov [w1], w2                    ; an address error trap
    nop
_done:
    bra _done
__T1Interrupt:
    inc w5, w5
    bclr IFS0, #3
    retfie
__T2Interrupt:
    inc w6, w6
    bclr IFS0, #7
    bclr IEC0, #7
    retfie
__AddressError:
    inc w7, w7
    bclr INTCON1, #3                ; ADDRERR
    retfie
