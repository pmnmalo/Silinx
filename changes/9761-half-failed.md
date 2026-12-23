In short:

- A save, a rename or a delete that fails halfway (a full disk, a file held by another program) no longer leaves the project
  half changed: it is as it was before, and the error says so.

In detail:

- **A change that fails halfway is taken back, wherever the project is kept (#9761, difference 22):** a new source stayed
  without its entry, a bench stayed changed when `silinx.json` was not, a file or a folder renamed or deleted stayed so with
  its entries as before, and New Project left a folder with no project. Now each is undone, on the server, in the browser's
  storage and in the picked folder. In the picked folder a file's original is removed only when its copy reads back the same,
  and a folder half removed is made whole again from its copy.
