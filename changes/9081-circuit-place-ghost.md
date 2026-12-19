In short:

- **No grey "ghost" of a deleted board on the bench:** a part or a board placed on a circuit or a bench no longer leaves its
  grey preview, labelled "?", under it, which showed once the part was deleted.

In detail:

- **The Circuit editor's placing preview cleared when the tool changes (#9081):** #8552 had left the reset of the placing
  preview, the wire's draft and the cable's first end inside a comment of the editor's tool change, so the preview stayed
  drawn where the part was placed (seen as a grey ghost once it was deleted or moved) and a wire's draft stayed after
  another tool was picked; the model and the project were right. A UI test places an Arduino Uno and an ESP32 on a bench,
  deletes the ESP32 and leaves a wire's draft for Select: nothing left drawn.
