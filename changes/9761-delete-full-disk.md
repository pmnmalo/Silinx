In detail:

- **A file is deleted for good on a full disk too, in the folder picked in the browser edition (#9761):** since a change that
  fails is taken back (difference 22), the file was copied to the `.trash` first, and with no room for the copy the delete was
  refused. Now its bytes are held in memory until `silinx.json` is written, and put back when it cannot be.
