In detail:

- **`disable` and the threads left running (#11168):** the simulator keeps, of each block a `disable` names, the threads forked in its runs (`inside`), and of a thread those left by the ones that ended (`strays`). A labelled `if`, `case` or loop is parsed as a named block.
