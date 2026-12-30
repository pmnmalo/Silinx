In short:

- **A project edited live, by several at the same moment:** what an editor types or draws just after opening a file is kept, and so
  is what another program, such as a Git pull, writes in a file the owner is opening or saving.

In detail:

- **What is typed before a file's editor is live (#11983):** what an editor of a shared project typed in the first moment after opening a
  file, or while it was read again, was replaced by the shared text. It is now put into it, by the parts each changed.
- **The owner's save of a drawing (#11984)** no longer takes off what an editor added while the save was on its way.
- **Another program's change of a file shared live (#11985)** is no longer taken back when the owner opens the file, saves it or draws in it
  at that moment.
- **Load from Disk of a drawing shared live (#11986)** gives the disk's version to everyone; the editors kept the one not chosen.
- **A random search of live sharing's races (#11945):** `test/collab-races.test.js` runs the page's own modules for several people on a
  simulated clock, network and disk; more sequences with `SILINX_RACES`, or `node test/races/run.mjs`.
