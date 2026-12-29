In short:

- VHDL simulation: a shared variable that two processes write keeps the last value written; its bits were `X` where the values differed.

In detail:

- **VHDL: a shared variable has no drivers (#11513):** a `std_logic` or a vector declared as a `shared variable` and written by two processes was resolved between them, as a signal is. It keeps the last value written, whole, by an element, a field or a slice, in a process or through a procedure, as in GHDL; so does an array or a record, the memory with two write ports.
