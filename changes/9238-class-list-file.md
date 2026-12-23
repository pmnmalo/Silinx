In short:

- **A class's list for an assistant:** `follow_project` reads the students' links from a file of the exchange folder, and saves
  them to one, so the links need not be given to the assistant.

In detail:

- **`follow_project`'s `links_file` and `save_list` (#9238):** the MCP server's *Open List…* and *Save List…*: a `.txt` or `.csv`
  of the exchange folder, a line a student, read instead of `links`; the class followed written to a new file, never over one
  that is there. The answer names the lines not taken by their numbers and quotes none.
- **Two links on one line of a class's list (#9238):** refused, on the page too. The start of the second link could be shown
  as the student's name. No released version has this fault, only development builds of 2026-12-23 and after.
