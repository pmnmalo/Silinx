; Silinx's dsPIC33 oracle program (#10949): modulo addressing in X and in Y, up and down, by the moves and by the
; prefetches; bit-reversed addressing by the moves' writes.
; Copyright 2026 Pedro Maló, MIT.
    watch MODCON XMODSRT XMODEND YMODSRT YMODEND XBREV
main:
    mov #0x3000, w15
    mov #0x1100, w0
    mov w0, XMODSRT
    mov #0x1107, w0
    mov w0, XMODEND
    mov #0x9100, w0
    mov w0, YMODSRT
    mov #0x9105, w0
    mov w0, YMODEND
    mov #0xcfa8, w0             ; X's by W8, Y's by W10, no bit-reversed pointer
    mov w0, MODCON
    nop
    mov #0x1100, w8
    mov #0x9100, w10
    mov #1, w1
    do #5, l1                   ; four words, round them
    mov w1, [w8++]
l1: inc w1, w1
    mov [w8--], w2
    mov [w8--], w2
    mov [w8--], w2
    mov [w8--], w2
    mov [--w8], w2
    mov [++w8], w3
    do #3, l2
    mov w1, [w10++]
l2: inc w1, w1
    movsac a, [w8]+=6, w4, [w10]+=4, w5
    movsac a, [w8]+=6, w4, [w10]+=4, w5
    movsac a, [w8]-=6, w4, [w10]-=4, w5
    movsac a, [w8]-=2, w4, [w10]-=2, w5
    mov #0x0f98, w0             ; both off
    mov w0, MODCON
    nop
    mov #0x01ff, w0             ; bit-reversed by W1
    mov w0, MODCON
    mov #0x8004, w0             ; 8 words
    mov w0, XBREV
    nop
    mov #0x1200, w1
    mov #0x1100, w2
    repeat #7
    mov [w2++], [w1++]
    mov w0, [w1]                ; the pointer as it is
    clr XBREV
    mov #0x0fff, w0
    mov w0, MODCON
    nop
    mov #0x1200, w3
    mov [w3++], w4
    mov [w3++], w5
    mov [w3++], w6
    mov [w3++], w7
done: bra done
