; Silinx's PIC18F452 oracle program (#10878): the table reads' four forms, a table read of the device's ID; the program
; memory: a row erased, eight bytes written and read back.
; Copyright 2026 Pedro Maló, MIT.
    watch TBLPTRL TBLPTRH TBLPTRU TABLAT EECON1
    movlw high data
    movwf TBLPTRH
    movlw low data
    movwf TBLPTRL
    tblrd*
    movff TABLAT, 0x00          ; 0x12
    tblrd*+
    tblrd*+
    movff TABLAT, 0x01          ; 0x34
    tblrd*-
    movff TABLAT, 0x02          ; 0x56
    tblrd+*
    movff TABLAT, 0x03          ; 0x56
    movlw 0x3f
    movwf TBLPTRU
    setf TBLPTRH
    movlw 0xff
    movwf TBLPTRL
    tblrd*                      ; DEVID2
    movff TABLAT, 0x04          ; 0x04
    clrf TBLPTRU
    movlw 0x02
    movwf TBLPTRH
    clrf TBLPTRL
    movlw 0x94                  ; EEPGD, FREE, WREN
    movwf EECON1
    rcall write                 ; the row at 0x200 erased
    tblrd*
    movff TABLAT, 0x05          ; 0xFF
    movlw 0xa1
    movwf TABLAT
    tblwt*+
    movlw 0xa2
    movwf TABLAT
    tblwt*
    tblwt+*
    movlw 0xa4
    movwf TABLAT
    tblwt*-
    movlw 0x84                  ; EEPGD, WREN
    movwf EECON1
    rcall write
    clrf EECON1
    clrf TBLPTRL
    tblrd*+
    movff TABLAT, 0x06          ; 0xA1
    tblrd*+
    movff TABLAT, 0x07          ; 0xA2
    tblrd*+
    movff TABLAT, 0x08          ; 0xA4
    tblrd*
    movff TABLAT, 0x09          ; 0xFF
done: bra done
write: movlw 0x55
    movwf EECON2
    movlw 0xaa
    movwf EECON2
    bsf EECON1, 1
    nop
    return
    org 0x180
data: dw 0x3412, 0x7856
    org 0x200
    dw 0x1111, 0x2222
