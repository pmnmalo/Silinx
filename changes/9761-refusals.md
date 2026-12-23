In detail:

- **What is refused is refused the same way wherever a project is kept (#9761, differences 1, 7, 8, 12, 13, 16 and 20):**
  - the browser edition's refusals have the local server's status (404: not there, 409: a name taken…);
  - `silinx.json` renamed or deleted: `silinx.json cannot be renamed`, `… cannot be deleted` in the browser edition too;
  - a file written with neither text nor bytes: `text: the whole text of the file`;
  - a project opened by what is no project's name: `invalid project name …`, not `not found`, in the browser's storage;
  - a project saved that is not there (deleted meanwhile): `project 'x' not found`, where the server said the file system's
    error;
