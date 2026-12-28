In short:

- **Live sharing:** an editor's change and a save of the owner's written one over the other at the same moment: no line is lost nor
  comes back at the next change, also when the save's last write fails.

In detail:

- **The text the disk has, whichever answer comes first (#11391):** an editor's change during which a save of the owner's began is
  followed by one more read of the file, and is taken for the disk's text only when the file has it (`wroteLast`, `core/collab-disk.js`).
  A drawing's the same way, the shared one then written over the save's.
