; @silinx/xc16's oracle (#7812): unsigned int swap_bytes(unsigned int v), its argument and result in w0
    .text
    .global _swap_bytes
_swap_bytes:
    swap w0
    return
