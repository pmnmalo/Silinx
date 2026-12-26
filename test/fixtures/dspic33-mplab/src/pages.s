; Silinx's dsPIC33 oracle program (#10949): the data above 0x7FFF: by page 1, by the program memory's pages (PSV), the
; stack's there whatever the page; then a pointer that steps past its page's end and back.
; Copyright 2026 Pedro Maló, MIT.
    watch DSRPAG DSWPAG
main:
    mov #0x3000, w15
    mov #0x9000, w8
    mov #0x1357, w0
    mov w0, [w8]
    mov [w8], w1
    mov #table, w2
    bset w2, #15
    movpag #0x200, DSRPAG
    mov [w2++], w3
    mov [w2++], w4
    mov.b [w2++], w5
    mov.b [w2++], w5
    sub w2, #4, w2
    movpag #0x300, DSRPAG       ; the high byte
    mov [w2], w6
    mov #0xa000, w15
    push w0
    pop w7
    mov #0x3000, w15
    movpag #1, DSRPAG
    movpag #0x200, DSRPAG
    mov #0xfffe, w9
    mov [w9++], w10
    mov [w9++], w10
    mov [--w9], w10
    mov [--w9], w10
    bra done
table:
    .pword 0x123456, 0x789abc, 0xdef012
done: bra done
