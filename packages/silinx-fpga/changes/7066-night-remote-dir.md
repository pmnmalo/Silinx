In detail:

- **Night 1's remote script takes an absolute work folder (#7066):** `research/s6/night1-remote.sh`'s `RW` may be an
  absolute path, which Docker mounts as it is, for a machine whose Docker shares another folder than the home; in the
  home as before otherwise. Tests: s6-research.
