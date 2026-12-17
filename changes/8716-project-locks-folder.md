In detail:

- **The project locks in the user's own folder (#8716):** the locks Silinx's processes share (the server, the MCP
  server, the CLI) are kept in `silinx-locks-<user id>` of the temporary files' folder, made the user's only (0700); one
  that is a symbolic link, no folder or another user's is refused, so another user of a lab's Linux computer can no
  longer block or redirect them by making the folder first.
