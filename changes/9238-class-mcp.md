In short:

- **An assistant follows a class too:** `follow_project` with `links` follows up to 32 students' live shares at once, read only,
  and says how each is in a line: the file open, the last activity, the last run.

In detail:

- **`follow_project`'s `links` (#9238):** the MCP server's side of *Follow a Class…*. The class is followed between the calls:
  `links: []` says how it is now, a link given again is tried again, and `stop` leaves some or all. A line that is no link, or
  whose address the server may not reach, is said with its number and the others are followed. No answer nor error has a
  link, a key or a room's id, and what a student wrote is untrusted text on that student's own line. `link` is no longer required
  by the tool's schema: a call has `link` or `links`.
