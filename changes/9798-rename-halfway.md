In short:

- **A rename that fails halfway:** in the browser edition, a file renamed in its case alone goes back to its name when the
  storage or the disk is full, and a project whose old name cannot be removed is no longer there twice.

In detail:

- **A file renamed in its case alone put back when its second move fails (#9798):** it stayed as `<name>.renaming-<time>`,
  out of the project's list; if it cannot be put back either, the error says the name it has. In a workspace folder, a
  rename whose copy fails no longer leaves an empty file under the new name.
- **A project renamed in the browser's storage whose old entry is not removed (#9799):** the new entry is taken back and
  the error said; before, the project was there under both names, with no error.
