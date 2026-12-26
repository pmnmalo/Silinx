; Silinx's PIC16F628A oracle program (#10878): the skips, eight calls deep, a table past a 256-word boundary by PCLATH.
; Copyright 2026 Pedro Maló, MIT.
    clrf 0x20
    movlw 3
    movwf 0x21
loop: incf 0x20, f
    decfsz 0x21, f
    goto loop
    call c1
    movlw high table
    movwf PCLATH
    movlw 2
    call table
    clrf PCLATH
    movwf 0x23                  ; 0x33
done: goto done
c1: call c2
    return
c2: call c3
    return
c3: call c4
    return
c4: call c5
    return
c5: call c6
    return
c6: call c7
    return
c7: call c8
    return
c8: incf 0x22, f
    return
    org 0x3f0
table: addwf PCL, f
    retlw 0x11
    retlw 0x22
    retlw 0x33
