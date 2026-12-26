; Silinx's dsPIC33 oracle program (#10949): the prefetches of the X and the Y data spaces, every step and [Wn+W12], the
; write-back to W13 and to [W13]+=2, in MAC, MSC, CLR, MOVSAC, MPY; a REPEATed MAC.
; Copyright 2026 Pedro Maló, MIT.
    watch acc
    .equ XBUF, 0x1100
    .equ YBUF, 0x9100
main:
    mov #0x3000, w15
    mov #XBUF, w8
    mov #YBUF, w10
    mov #0x1111, w0
    mov #0x0321, w1
    mov w8, w2
    mov w10, w3
    repeat #15
    mov w0, [w2++]
    repeat #15
    mov w1, [w3++]
    mov #16, w4
    mov #XBUF, w2
    mov #YBUF, w3
fill:
    add w0, [w2], [w2++]        ; each word its own value
    add w1, [w3], [w3++]
    add w0, #7, w0
    add w1, #3, w1
    dec w4, w4
    bra nz, fill
    mov #XBUF+16, w8
    mov #XBUF+18, w9
    mov #YBUF+16, w10
    mov #YBUF+18, w11
    mov #6, w12
    mov #0x1200, w13
    clr a, [w8]+=2, w4, [w10]+=2, w5
    mac w4*w5, a, [w8]+=4, w4, [w10]+=4, w5
    mac w4*w5, a, [w8]+=6, w4, [w10]+=6, w5
    mac w4*w5, a, [w8]-=2, w6, [w10]-=2, w7
    mac w6*w7, a, [w8]-=4, w6, [w10]-=4, w7
    msc w6*w7, a, [w8]-=6, w4, [w10]-=6, w5
    mac w4*w5, b, [w9]+=2, w4, [w11]+=2, w5, w13
    mov #0x1200, w13
    mac w4*w5, b, [w9+w12], w4, [w11+w12], w5, [w13]+=2
    msc w4*w5, a, [w9], w4, [w11], w5, [w13]+=2
    mpy w4*w5, a, [w9]-=2, w4
    mpy.n w4*w5, b, [w11]-=2, w5
    mpy w4*w4, a, [w8]+=2, w4, [w11]+=2, w6
    mac w6*w6, a, [w9]+=2, w5, [w10]+=2, w6
    movsac a, [w9]-=2, w4, [w11+w12], w7, [w13]+=2
    clr b, [w8]+=2, w4, [w10]+=2, w5, [w13]+=2
    mov #0x1200, w13
    mov [w13++], w0
    mov [w13++], w1
    mov [w13++], w2
    mov [w13++], w3
    mov #XBUF, w8
    mov #YBUF, w10
    clr a, [w8]+=2, w4, [w10]+=2, w5
    repeat #7
    mac w4*w5, a, [w8]+=2, w4, [w10]+=2, w5
    sac.r a, w0
done: bra done
