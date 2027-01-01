In detail:

- **CI's long unit tests that say nothing of the system run on Linux only (#11478):** 168 more files, each over a minute
  (`LONG` in `scripts/test-shard.mjs`, beside `HEAVY`), no longer run again on Windows and macOS, where they were about 40% of the
  unit tests' time. Linux runs every file as before; each family of the toolchain keeps a quick build on the three systems, and
  so do the tests of projects on disk, processes, threads and memory.
