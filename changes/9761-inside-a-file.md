In detail:

- **A file written at a folder's name or inside a file refused in every place (#9761, difference 9):** the browser's storage
  took both, which a folder on the disk cannot hold, so the project could not be exported to one or opened there whole; and
  the picked folder's error was the browser's own. Now all say `'src' is a folder, not a file` and `'notes.txt' is a file,
  not a folder`, as the server. A project that already has such a file opens, and the file can be moved out. The picked folder looks for
  what it renames on the disk, as the server does: a file of `build/` is found.
