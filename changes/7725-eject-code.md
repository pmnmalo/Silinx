In detail:

- **Eject of a processor node's drawing's code in its own language (#7725):** Eject of a CPU drawing's C, C++ or
  MicroPython wrote a `.vhd` holding the C, in the interface and the MCP. It now writes `<module>_copy.c` (`.cpp`, `.py`)
  beside it, its first line a `//` or `#` comment saying where it came from, without its silinx-sync line, and its C's
  names that its module prefixes (`<module>_init`, `<module>_tick`, `<module>_State`) renamed `<module>_copy_…`, so that
  both build in the node (core/eject.js ejectHdl, ejectedText; web/js/eject-ui.js; the MCP's eject).
