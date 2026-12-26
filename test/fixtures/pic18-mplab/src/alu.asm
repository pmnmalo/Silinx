; Silinx's PIC18F452 oracle program (#10878): the arithmetic and the logic on W, a register and a literal, their five
; flags; the multiplier; DAW; the rotates.
; Copyright 2026 Pedro Maló, MIT.
    movlw 0x7f
    movwf 0x00
    addlw 0x01                  ; 0x80: OV, N, DC
    movwf 0x01
    addwf 0x01, w               ; 0x00: C, OV, Z
    addwfc 0x00, f              ; 0x80
    movlw 0x81
    subwf 0x00, w               ; 0xFF: a borrow
    movwf 0x02
    subwfb 0x00, f              ; 0x80 - 0xFF - 1
    subfwb 0x00, w
    movwf 0x03
    sublw 0x10
    movwf 0x04
    negf 0x04
    movlw 0x80
    movwf 0x05
    negf 0x05                   ; 0x80 again: OV
    incf 0x05, f
    decf 0x05, w
    decf 0x05, f
    decf 0x05, f                ; 0x7F: OV
    comf 0x05, f                ; 0x80
    movlw 0x3c
    andwf 0x02, f               ; 0x3C
    iorwf 0x05, f               ; 0xBC
    xorwf 0x05, w               ; 0x80
    andlw 0xf0
    iorlw 0x0f
    xorlw 0x8f                  ; 0x00
    movlw 0x27
    addlw 0x35                  ; 0x5C
    daw                         ; 0x62
    movwf 0x06
    movlw 0x99
    addlw 0x99
    daw                         ; 0x98, C
    movwf 0x07
    movlw 0x9b
    movwf 0x08
    rlcf 0x08, f
    rrcf 0x08, f
    rlncf 0x08, f
    rrncf 0x08, w
    swapf 0x08, f
    movlw 0xff
    mullw 0xfe                  ; 0xFD02
    movwf 0x09
    mulwf 0x08
    clrf 0x0a
    setf 0x0b
    movf 0x0b, f
    movf 0x0a, w
    btg 0x0a, 7
    bsf 0x0a, 0
    bcf 0x0a, 7                 ; 0x01
    nop
    clrwdt
done: bra done
