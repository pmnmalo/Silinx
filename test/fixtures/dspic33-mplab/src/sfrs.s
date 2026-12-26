; Silinx's dsPIC33 oracle program (#10949): registers written with ones, the bits each has; ADC2's input scan and its
; fourth control register, at the addresses the data sheet's register map prints and at ADC1's offsets.
; Copyright 2026 Pedro Maló, MIT.
    watch CORCON SPLIM TBLPAG MODCON XMODSRT XMODEND XBREV INTCON1 INTCON2 INTCON3 INTCON4 PR1 AD2CSSL AD2CON4 AD2CSSL_MAP AD2CON4_MAP
main:
    mov #0x3000, w15
    mov #0xffff, w0
    mov w0, SPLIM
    mov w0, TBLPAG
    mov w0, XMODSRT
    mov w0, XMODEND
    mov w0, PR1
    mov w0, MODCON
    clr MODCON
    mov w0, XBREV
    clr XBREV
    mov w0, CORCON
    clr CORCON
    mov w0, INTCON3
    clr INTCON3
    mov w0, AD2CSSL
    mov #0x0007, w1
    mov w1, AD2CON4
    mov w0, AD2CSSL_MAP
    mov w1, AD2CON4_MAP
done: bra done
