In short:

- **Two people who add a cable, an input or a part to a shared drawing at the same moment both keep theirs:** one of the
  two was lost without a word.

In detail:

- **Two changes of one value at the same moment, both kept (#9379):** a drawing's cables, inputs, outputs and registers were
  each one value of the shared document, and two new parts or wires of a circuit took the same next id: of two changes
  made at once only one stayed. The owner's side now sees that they were made without knowing of each other and puts back
  what was left out (`core/collab-both.js`): the lists' objects added, changed and deleted by each, and a part, wire or
  cable under the next free id, its author's cables following it. An editor with an older page is covered too.
