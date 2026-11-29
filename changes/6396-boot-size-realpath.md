In detail:

- **boot-size counts each module once (#6396):** with a `node_modules` that is a symlink (another checkout's install),
  scripts/boot-size.mjs gave the page's import-map names a path through the link and a package's own bare imports
  the real one, so lib0 was two sets of modules (14 more, and its code twice in the eager bundle) and a worktree
  measured more than CI. Its esbuild plugin now resolves each module to its real path; `bootSize({ root })` measures
  another tree, and test/boot-size.test.js measures one with `node_modules` a directory and a symlink to it: the same.
