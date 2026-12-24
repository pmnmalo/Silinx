In detail:

- The HLS's comparison (`scripts/hls-compare.mjs`) finds a checkout's commit whatever way its path is written: on Windows a folder given by
  its short name was not taken as a checkout, so its kept results were never gone on from (#1862).
