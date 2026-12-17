In detail:

- **The kept-file route's test holds a pinned file (#8775):** since #8715 the JSPI MicroPython route serves a kept file
  only when it is the pinned one; its test (#7545) now pins its own file (`MICROPYTHON_JSPI_TESTING`) rather than
  download the real build.
