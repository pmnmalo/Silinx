; Silinx's crt0 for the PIC24 (#5491): the stack and its limit, the C data's initial values (the pic30 linker's
; .dinit records) and main; an interrupt with no handler resets.
    .section .init, code
    .global __reset
    .global __resetPRI
__reset:
__resetPRI:
    mov #__SP_init, w15
    mov #__SPLIM_init, w0
    mov w0, _SPLIM
    nop
    mov #__dinit_tbloffset, w0
    mov #__dinit_tblpage, w1
    mov w1, _TBLPAG
    rcall __data_init
    call _main
    reset                     ; main returned
__data_init:                  ; w0 the records (TBLPAG their page)
1:  tblrdl [w0], w2           ; the destination
    add w0, #2, w0
    cp0 w2
    bra z, 9f
    tblrdl [w0], w3           ; the length (bytes)
    add w0, #2, w0
    tblrdl [w0], w4           ; the format
    add w0, #2, w0
    and #0x7f, w4
    bra z, 2f
    cp w4, #1
    bra z, 4f
    cp w4, #2
    bra z, 6f
    bra 1b                    ; a call (C++'s): not here
2:  cp0 w3                    ; zeros
    bra z, 1b
    clr.b [w2++]
    dec w3, w3
    bra 2b
4:  cp0 w3                    ; two bytes a program word
    bra z, 1b
    tblrdl.b [w0++], [w2++]
    dec w3, w3
    bra z, 5f
    tblrdl.b [w0--], [w2++]
    dec w3, w3
5:  bclr w0, #0
    add w0, #2, w0
    bra 4b
6:  cp0 w3                    ; three bytes a program word
    bra z, 1b
    tblrdl.b [w0++], [w2++]
    dec w3, w3
    bra z, 7f
    tblrdl.b [w0--], [w2++]
    dec w3, w3
    bra z, 7f
    tblrdh.b [w0], [w2++]
    dec w3, w3
7:  bclr w0, #0
    add w0, #2, w0
    bra 6b
9:  return
    .text
    .global __DefaultInterrupt
    .weak __DefaultInterrupt
__DefaultInterrupt:
    reset
