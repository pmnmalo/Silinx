In short:

- **A project edited live, a file renamed or deleted while someone else works in it:** what they typed or drew is kept, the owner's too.

In detail:

- **A file an editor renames or deletes (#12001)** without having seen the last change someone made in it lost that change when the owner had made it,
  or when it was on the owner's disk already. It is now put in the renamed file, or kept in `<name>.late.<ext>`, and said; the owner is
  no longer asked about the file, nor does their autosave make it again under its old name.
- **A drawing an editor renames as another program writes it (#12284):** when that rename could not be made, what the editor had drawn before it was shown to
  everyone and never written in the file. It is now.
- **A drawing the owner opens just after an editor renamed it (#12285):** what the owner drew made the file again under its old name, two drawings
  with one HDL file. It now goes into the renamed one.
- **A file the owner and an editor rename at the same moment (#12286, #12287):** it is two files, one of each name, everyone is told both names in
  the Console, and what the editor typed just before
  renaming it is in theirs, whatever the owner's open editor had.
- **A drawing an editor renames as another program changes other objects of it (#12284):** the two are merged, as in a text, and the rename is made; it was
  refused. Where both changed the same part, of a drawing or a text, the rename is refused as before, and what the editor had in it is now
  kept in `<name>.late.<ext>`.
- **Stop Sharing as an editor renames or deletes a file the owner has open (#12001):** the owner's document of it goes on being saved, and a deletion
  that comes after does not take what the owner changed since.
