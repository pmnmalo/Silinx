In short:

- **A project edited live, a file renamed or deleted while someone else works in it:** what they typed or drew is kept, the owner's too.

In detail:

- **A file an editor renames or deletes (#12001)** without having seen the last change someone made in it lost that change when the owner had made it,
  or when it was on the owner's disk already. It is now put in the renamed file, or kept in `<name>.late.<ext>`, and said; the owner is
  no longer asked about the file, nor does their autosave make it again under its old name.
