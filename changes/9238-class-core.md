In detail:

- **Several shared projects followed at once, the core (#9238):** `core/collab-class.js` follows a class's rooms, each a
  read-only session of its own, and gives a row for each: the project, the file open, the last activity, the runs' marks and
  who is in it. The joins are paced, 8 at a time: all 30 of a class at once, a relay refused 14 (it lets 16 connections of one
  address wait). A room lost is joined again on its own, and one that ended or has a wrong key leaves the others as they are.
  `core/collab-class-list.js` reads and writes the list of the students' links. The page and the MCP tool come next.
