In detail:

- **Restore in Versions… of a live shared project is asked of its owner again (#10631):** since #10532, in no release, an
  editor's page restored the project of that name on its own server, and the owner's was left as it was. The calls the page's
  history wraps are now the shared project's own while it is followed: a pull, a branch switched or merged, a contribution
  merged, a KiCad import and an ISE project's update are refused there, as before.
