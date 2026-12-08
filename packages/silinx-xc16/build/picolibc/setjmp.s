; Silinx (@silinx/xc16, #7816): setjmp and longjmp for picolibc on the PIC24. The buffer (_JBLEN 10 words, picolibc.h):
; W8 to W14 (the registers a function keeps, W14 its frame pointer), the caller's return address (its two words, which
; CALL pushed: [W15-4] and [W15-2] on entry) and the stack pointer. longjmp restores them, writes that return address
; back under the stack pointer and returns there: setjmp's call returns again, with longjmp's value (1 for a 0).
    .text
    .global _setjmp
    .global _longjmp
_setjmp:                        ; w0: the buffer
    mov w8, [w0++]
    mov w9, [w0++]
    mov w10, [w0++]
    mov w11, [w0++]
    mov w12, [w0++]
    mov w13, [w0++]
    mov w14, [w0++]
    mov [w15-4], w1
    mov w1, [w0++]
    mov [w15-2], w1
    mov w1, [w0++]
    mov w15, [w0]
    clr w0
    return
_longjmp:                       ; w0: the buffer, w1: the value
    mov [w0++], w8
    mov [w0++], w9
    mov [w0++], w10
    mov [w0++], w11
    mov [w0++], w12
    mov [w0++], w13
    mov [w0++], w14
    mov [w0++], w2
    mov [w0++], w3
    mov [w0], w15
    mov w2, [w15-4]
    mov w3, [w15-2]
    mov w1, w0
    cp0 w0
    bra nz, 1f
    mov #1, w0
1:  return
