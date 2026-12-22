; Silinx's PIC16F877A oracle program (#5506): every operation on W, a file register and a literal, its flags
; (STATUS), the results in 0x20 to 0x2A.
; Copyright 2026 Pedro Maló, MIT.
    config 0x3f3a               ; HS; the watchdog, the brown-out reset and low-voltage programming off
    movlw 0x9c
    movwf 0x20
    movlw 0x64
    addwf 0x20, f               ; 0x00: C, DC and Z
    movwf 0x21
    movlw 0x0f
    addwf 0x21, w               ; 0x73: DC
    movwf 0x22
    subwf 0x21, w               ; 0x64 - 0x73: 0xF1, a borrow
    movwf 0x23
    subwf 0x21, f               ; 0x64 - 0xF1: 0x73
    addlw 0x90                  ; 0x81
    movwf 0x24
    sublw 0x81                  ; 0x00
    movwf 0x25
    movlw 0x5a
    andlw 0x0f
    iorlw 0xc0
    xorlw 0xca                  ; 0x00
    movwf 0x26
    movlw 0xf0
    andwf 0x22, f               ; 0x70
    iorwf 0x23, f               ; 0xF1
    xorwf 0x24, f               ; 0x71
    comf 0x24, w                ; 0x8E
    movwf 0x27
    incf 0x27, f                ; 0x8F
    decf 0x27, w
    movwf 0x28
    clrf 0x28
    clrw
    movwf 0x29
    bsf STATUS, 0
    rlf 0x27, f                 ; 0x1F, C 1
    rrf 0x27, w                 ; 0x8F, C 1
    movwf 0x2a
    swapf 0x2a, f               ; 0xF8
    movf 0x2a, f
    movf 0x29, w                ; Z
    nop
    clrwdt
done: goto done
