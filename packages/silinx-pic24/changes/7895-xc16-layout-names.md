In short:

- **The assembler's programs are XC16's, word for word:** linked with the device's own layout (the code from 0x104, after
  the vector table and the linker's `__DefaultInterrupt`), and the PIC24FJ1024GB610's names are XC16's.

In detail:

- **The linker's layout as XC16's p24FJ1024GB610.gld (#7895):** the vector table ends at 0x0FE (no alternate table
  there): the program starts at 0x100 (`LINK.CODE_BASE`), with the linker's `__DefaultInterrupt` (BREAK, RESET) first
  and the code from 0x104 (from 0x100 when the source has its own `.global __DefaultInterrupt`; one not `.global` is
  warned of, the linker's used). It was 0x200 and a RESET after the program, so every word of every example differed
  from XC16's.
- **The names as XC16's (#7895):** the trap vectors `__GeneralError` (0x008) and `__NVMError` (0x010) (were
  `__HardTrapError`, `__SoftTrapError`); the port bits of the 100-pin device's pins only (`device.js`'s `PORT_PINS`, the
  ports' masks); `RPINR0` to `RPINR29` the device has (no `RPINR5`…, no `RPINR30` to `RPINR37` over the RPORs); no `PSV`
  bit; `T32_T2CON`, `T32_T4CON` for `T32`; `FNOSC_OSCFDIV` for `FNOSC_FRCDIV`; no `FWDTEN_ON_ACTIVE`, `FWDTEN_SWON`.
- **handle()'s jump table (#7905):** a GOTO per program label a `handle()` names, in the order of their first
  `handle()`, before the linker's `__DefaultInterrupt`, as XC16's linker makes it; a data label in `handle()`,
  `tblpage()` or `tbloffset()` refused.
- **The data sections where XC16's linker puts them (#7906):** near ones first (`.nbss`, a `near` section), then the
  largest first, each padded to its alignment; the debugger's variables each to its section's end.
- **CLR WREG, SETM WREG (#7907):** the file-register form with the result to WREG (0xEF0000), xc16-as's, not CLR W0's.
- **tblpage() of a program label (#7908):** its page with bit 8 set, as XC16's linker relocates it.
- **.org and .align (#7909):** in a linked program `.org` is an offset from the code's start (`assemble()`'s `section`
  option; the raw assembler's an address still), the words between and `.align`'s NOPs (were 0xFFFFFF); the code
  aligned as its largest `.align`, its end too.
- **After a REPEAT (#7904):** the 18 instructions xc16-as refuses there (BRA, CALL, GOTO, RETURN, DISI, LNK, MOV.D,
  CPSEQ…) are errors, xc16-as's words.
