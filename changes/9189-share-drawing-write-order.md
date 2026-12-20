In short:
- Live sharing: two editors changing one drawing at once no longer risk one change being lost on the owner's disk.

In detail:
- The owner's writes of a shared drawing's merged model in the same line as its other writes and the reads of the disk (core/collab-files.js editQueue's `task`): the watcher's read of the project, asked after the first of two writes of a drawing, ran beside them and could publish the older model over the merged one, an editor's change lost on the disk (test/mcp-collab.test.js's truth table, once on Windows) (#9189)
