In detail:

- **The MCP's `list_projects` and `open_link` label a project's own text (#6929):** `list_projects` returns each
  project's top, board and device as its `silinx.json` says them, and why a damaged one cannot be read (which quotes the
  file's start): text an imported zip, a clone or a followed project chose, now labelled untrusted with its nonce whenever
  a project is listed (an empty workspace's answer says `untrusted: false`). `link`'s `open` on an example whose project
  is there already prints that project's top and board, labelled too.
