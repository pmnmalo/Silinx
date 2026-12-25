In detail:

- **Silinx HLS reads the drawings' kinds from their one table (#10703)**, `core/drawing-kinds.js`, to leave the drawings out of
  a project's RTL blackbox descriptions; it had a list of its own, the last whole one written by hand. Nothing changes in use.
