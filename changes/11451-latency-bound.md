In detail:

- **The live sharing's latency test on a slow machine (#11451):** a large file's bound follows how long a fixed piece of work,
  none of Silinx's, takes on the machine at that moment; it failed at 60.7 ms against 60 on a slow Windows runner. A delay put
  in on purpose is still found.
