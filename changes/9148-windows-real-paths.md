In detail:

- **The unit tests on Windows (#9148, #9025, #9021):** the workspace folder's checks (#8876) compare real paths as
  `fs.realpath` gives them, Windows's long names (`runneradmin`), never the 8.3 short ones of `os.tmpdir()`
  (`RUNNER~1`): `systemFolderError` reads the temporary, home and configuration folders with `realpathSync.native`,
  and checks a folder inside another with the separator of the platform it is asked for (a Linux path checked on
  Windows too); the MCP's workspace_folder says a folder in the home as `~/…` with `/` on every system, as it says
  `<workspace>/…`. Tests: workspace-folder and mcp-workspace take their scratch folders' native real paths, skip what
  Windows has not (another user's uid, `/usr`, `/`), and mcp-workspace a home of its own (Windows's temporary folder is
  in the user's home); mcp-relay writes the user's `relay.relays` as a new config.json put in place, so the server,
  which reads it again by its status only (#4775), sees the change: two writes of the same size within Windows's clock
  tick (about 15 ms) had the same times, and the relay the test had just named was refused.
