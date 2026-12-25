In detail:

- **New names in three of the MCP's answers (#10872):** `new_project` and `new_project_from_example` for a processor board say
  its device in `devices`, as `project_info` does, and its bench's document in `bench`; `set_top` says it in `bench` too, when
  the bench is the top. Their old names, `node` and `system`, stay beside the new ones for one release, then go. A client
  that reads them takes `devices[0].name` and `bench`.
