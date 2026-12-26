In detail:

- **VHDL: two output ports, or a port and a process, on the same bit of a vector give it one change a delta (#11145),** and no event when its resolved value stays the same.
- **VHDL: an input port connected to a bit or a slice has its new value before the processes that read it run (#11175):** a flip-flop read the old data when its clock changed in the same delta.
