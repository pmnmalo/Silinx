In short:

- **Merge Contribution** keeps a file that the contributor renamed only in case (`Counter.vhd` to `counter.vhd`): it
  was deleted.

In detail:

- **Case-only renames in merges, restores and pulls (#9290):** Merge Contribution, Undo Merge, a version's Restore and
  a pull through GitHub's API compare files by the project's spelling and make such a change a rename, of a file or of
  a folder, instead of a file written and then removed; both sides' changes to the file are merged under its new name.
  A pull whose new file would be written over one of the project's own, its name in another case, is refused as a
  conflict. The files these commands remove go to the workspace's `.trash`.
