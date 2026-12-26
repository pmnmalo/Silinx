In detail:

- **The Cora Z7-07S's test of 51 block RAMs passes on Windows** (#10999): it made its project's folder as a path with both
  separators, which the build refuses there ("file path escapes project"); made with `path.join` now, as the other tests'.
