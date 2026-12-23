In detail:

- **A file's byte order mark left out of its text, and kept in the file, in every place (#9761, difference 15):** the server
  and the browser's storage gave it as the text's first character, and the picked folder left it out but lost it from the
  file when it was saved. Now a text is read without it everywhere, and a file that has one still has it once written.
