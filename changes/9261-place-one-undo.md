In short:

- **A Terminal, an MQTT broker or a board placed on the bench** is undone in one step.

In detail:

- **A device placed on the bench is one Undo (#9261):** its label, its device's name, is given in the same edit as its
  placement. Before, the first Undo only took the label off (`its boards and cables follow term → T1`) and left the part on
  the bench; Redo puts it back labelled.
