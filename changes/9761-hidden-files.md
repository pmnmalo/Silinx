In detail:

- **A hidden file refused in every place (#9761, difference 10):** the server never reads, renames nor deletes one (`.git`,
  `.env`), but the browser edition deleted it, in its storage and in the picked folder, and read it in its storage: a clone's
  `.git` could go. Now all refuse it, by name, in the server's words. Its
  refusals name the path as it was asked for, as the server's do.
  One that a project of before has in the browser's own storage can still be deleted, as nothing else could remove it there.
