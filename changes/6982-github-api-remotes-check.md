In detail:

- **The MCP's git through GitHub's API (`SILINX_GIT=github`) follows `mcp.remotes` (#6982):** a commit, a new branch and
  a merge of a project the MCP cloned are checked as its push is; the interface's, and the system git's, are unchanged.
  Tests: `test/mcp-git-github.test.js`, `test/mcp-git.test.js`.
