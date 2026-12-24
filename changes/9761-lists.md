In detail:

- **A list of projects and a project's sources say the same in every place (#9761, difference 21):** the list of the browser
  edition has each project's constraints file too, and a source says `missing`, true or false, on the local server too.
- **A file of `build/` is never listed and always read back, in every place (#9761, difference 14):** the browser's storage
  listed it among the project's files, and the picked folder no longer found it once the project was opened again.
- **A project of before opened in the picked folder is moved into its device's folder when that folder is there, empty (#9761,
  difference 23):** it was left as it was, with the same error at each opening; the server had it corrected (#7298).
