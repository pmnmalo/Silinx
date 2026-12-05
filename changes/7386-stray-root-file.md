In detail:
- A project already in its device's folder that gets a file at its root `src/` (a write_file, an outside edit) opens again: the file is moved into the folder's `src/` by itself, instead of the whole root `src/` onto the existing folder, which stopped the project from opening; a file whose place is taken stays where it is (Fixes #7386).
