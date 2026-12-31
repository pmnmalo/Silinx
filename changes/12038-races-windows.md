In detail:

- **The random search of live sharing's races runs on Windows (#12038):** it took a page module's name from its path, cut at `/`, which
  gave the whole path there, and read no module. The name is the URL's own. A repository-wide test finds a file's path cut at `/`.
