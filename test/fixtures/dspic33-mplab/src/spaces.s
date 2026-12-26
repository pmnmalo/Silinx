; Silinx's dsPIC33 oracle program (#10949): an X prefetch from the Y data space and a Y prefetch from X's: the manuals
; say what each may address, not what the other gives. The emulator reads 0.
; Copyright 2026 Pedro Maló, MIT.
    watch acc
main:
    mov #0x3000, w15
    mov #0x1234, w0
    mov #0x9100, w8
    mov w0, [w8]
    mov #0x1100, w10
    mov w0, [w10]
    mov #1, w4
    mov #1, w5
    movsac a, [w8], w4
    movsac a, [w10], w5
    mac w4*w5, a, [w8]+=2, w4, [w10]+=2, w5
done: bra done
