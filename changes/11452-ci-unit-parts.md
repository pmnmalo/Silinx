In detail:

- **CI's unit tests in parts of about an hour at most (#11452):** two parts were cancelled at their job's 90 minutes at
  16.1.0's release. Fourteen parts on Linux and twelve on Windows (nine and eight), the files' recorded times refreshed, and
  the number of each system's parts said in one place, `UNIT_PARTS` of `scripts/test-shard.mjs`. A test tells when a part
  comes near its limit on a slow machine. The examples packed by nextpnr's Map on the Nexys3 are tested in two files, and a
  pull request's tests take at most 40 parts (36).
