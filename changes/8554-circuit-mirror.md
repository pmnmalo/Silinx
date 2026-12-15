In short:

- **Parts mirrored on the bench:** a part of a circuit or the bench is mirrored horizontally (Ctrl+M) or vertically and
  turned the other way (Shift+R), from the toolbar, its menu and its Properties; boards and breadboards still only turn.

In detail:

- **A circuit's parts mirrored and turned anticlockwise (#8554):** Mirror Horizontal (Ctrl+M) and Mirror Vertical, the
  Schematic editor's buttons, beside Rotate; R and Ctrl+R turn a quarter clockwise, Shift+R anticlockwise; the part's menu
  has Rotate, Rotate Left, Mirror Horizontal and Mirror Vertical, its Properties Rotation and Mirrored. The part flips
  about its pin 1 (a selection about its first part's), its drawing, its pins and the wires' ends on them with it, its
  texts kept readable. Saved as the part's `mirror: true` (a file without it as before), kept by Undo, Copy and Paste,
  Change…. A board, a shield, a breadboard and a bench's instrument turn but are not mirrored, as on a real bench: refused,
  said in the console. `edit_circuit` gains `mirror { id | ids, vertical, keep }`; `rotate`'s `by: -1` turns anticlockwise.
