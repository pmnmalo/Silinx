In short:

- **An assistant that edits a shared project keeps what you changed meanwhile:** its write of a file is merged with your
  changes since it read the file; where you both changed the same line, or the same field of a drawing, it is refused.

In detail:

- **`follow_project`'s write from an older reading (#9374):** the whole text it writes was compared with the file as it
  is now, so what the owner or another editor had changed since the assistant read it was deleted, the answer saying
  "merged". Now what it changed is taken against the text it last read (`core/collab-write.js`): a text merged by its
  lines, a drawing by its objects' fields (`core/collab-model.js` drawingClashes), the others' changes kept, said. The
  same part changed by both, or a file it did not read (`path`): refused, nothing written. An edit of a text replaces each
  part that differs on its own (`core/text-spans.js`), not all from the first to the last, so what another types between
  them stays, and one the owner refuses is refused whole.
