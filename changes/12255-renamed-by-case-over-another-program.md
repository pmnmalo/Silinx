In detail:

- **A text renamed by its case alone as another program changes it (#12255):** in a shared project, an editor's change under the new spelling was written over what a Git
  command, or another program, had just put in the file, with nothing said. Both changes are now in the file; in the same lines, the editor's
  is kept in `<name>.late.<ext>`, and said.
