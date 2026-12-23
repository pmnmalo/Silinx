In detail:

- **A folder that holds a hidden file is neither renamed nor deleted in any place (#9761, difference 11):** the server
  refused it, the browser edition took the hidden file with the folder, in its storage and in the picked folder: a clone's
  `.git` inside it was lost. Now all refuse, naming the file; a Mac's `.DS_Store` does not count.
  In the browser's own storage such a folder of a project of before can still be deleted.
