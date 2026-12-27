In short:

- **A build's folder is a folder of the project itself:** when `build`, or a build's folder in it, is a link, the build is refused:
  the message names the link to remove.

In detail:

- **A build's folder is a folder of the project itself (#11384):** `build/`, `build/nodes/<device>/` and a build's own folders in
  them, on the local server and in its MCP tools. A link there is refused, one to another folder of the same project too:
  "'build/nodes' is a link, not a folder of the project: remove the link, then build again".
