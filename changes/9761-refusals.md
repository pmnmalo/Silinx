In short:

- **Browser edition:** a file deleted that another tab or program deleted already is said so (`no file or folder …`) and
  leaves the list; nothing was said before.

In detail:

- **What is refused is refused the same way wherever a project is kept (#9761, differences 1, 7, 8, 12, 13, 16 and 20):**
  - the browser edition's refusals have the local server's status (404: not there, 409: a name taken…);
  - `silinx.json` renamed or deleted: `silinx.json cannot be renamed`, `… cannot be deleted` in the browser edition too;
  - a file written with neither text nor bytes: `text: the whole text of the file`;
  - a project opened by what is no project's name: `invalid project name …`, not `not found`, in the browser's storage;
  - a project saved that is not there (deleted meanwhile): `project 'x' not found`, where the server said the file system's
    error;
  - a file deleted that is not there (another tab's or program's deletion): `no file or folder 'x' in the project 'p'` in the
    browser edition too, which said nothing; its row leaves the list, and Remove no longer says after it that the file is
    kept in the project folder. For a command's own steps such a file is nothing to do;
  - a project saved with a top module, or a simulation top, that is no identifier: refused in the browser edition too; one
    of before that has such a top opens and is changed as before.
