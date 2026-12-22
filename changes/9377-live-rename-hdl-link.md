In detail:

- **An editor's rename of a drawing's generated HDL (#9377):** through a live share (`follow_project`'s `source` rename),
  the drawing stayed linked to the old path, so its next HDL went there and the renamed file, now old, was the one
  compiled. The owner's side makes an editor's rename as `rename_file` does: the drawings' links follow, and the file
  keeps its encoding.
