In short:

- **Undo Merge** after a merge that stopped halfway keeps what you did since.

In detail:

- **Undo Merge of an unfinished merge (#9323):** after a merge that stopped halfway (a file that could not be written), it
  removed every file made since and wrote over those changed since. It now puts back what the merge itself wrote, renamed
  or removed, and keeps a file made, changed or deleted since, naming it in the console; `silinx.json` the same, field by
  field. An undo that stopped, done again, does the same. In the MCP too (`undo_merge`).
