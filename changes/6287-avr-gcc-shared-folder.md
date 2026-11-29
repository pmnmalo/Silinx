In detail:

- **Arduino's compiler kept once by two processes at a time (#6287):** two processes that found no avr-gcc kept
  (a fresh installation, the tests' shared folder on a cold cache) both downloaded it, and the second deleted the
  folder the first had just kept, under a process compiling from it, or its rename failed. The second now uses the
  folder already kept whole and drops its own copy. The Arduino UI test's shared folder is named by the pinned
  version (it said `0.1.0`).
