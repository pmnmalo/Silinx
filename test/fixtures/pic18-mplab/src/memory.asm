; Silinx's PIC18F452 oracle program (#10878): the banks by BSR and the access bank, MOVFF, LFSR, the five ways through an
; FSR, an FSR past a bank's end, the addresses that hold nothing.
; Copyright 2026 Pedro Maló, MIT.
    movlw 0x21
    movwf 0x00
    movlb 1
    movwf 0x100, banked
    movwf 0x1ff, banked
    movlb 5
    movwf 0x5ff, banked         ; the RAM's last byte
    movlb 6
    movwf 0x600, banked         ; nothing there
    movf 0x600, w, banked
    movwf 0x01                  ; 0x00
    movlb 15
    movf 0xfe8, w, banked       ; WREG through its bank
    movlb 0
    movwf 0x90, banked
    movff 0x1ff, 0x02
    movff 0x02, 0x3ab
    lfsr 0, 0x0fe
    movlw 0x31
    movwf POSTINC0
    movlw 0x32
    movwf POSTINC0
    movlw 0x33
    movwf POSTINC0              ; 0x100
    movf POSTDEC0, w
    movf INDF0, w
    movwf 0x03                  ; 0x33
    movf POSTDEC0, w
    movwf 0x04                  ; 0x33
    movf PREINC0, w
    lfsr 1, 0x100
    movlw 0xfe                  ; -2
    movf PLUSW1, w
    movwf 0x05                  ; 0x31
    lfsr 2, 0x0ff
    incf PREINC2, f
    movff INDF2, 0x06           ; 0x34
    movff POSTINC2, PREINC1
    movff 0x101, 0x07           ; 0x34
    movlw 0x0f
    movwf BSR
    clrf BSR
    lfsr 0, 0xfff
    movf POSTINC0, w            ; FSR0 past 0xFFF
    lfsr 0, 0xfef               ; INDF0 by itself
    movf INDF0, w
    movwf 0x08                  ; 0x00
done: bra done
