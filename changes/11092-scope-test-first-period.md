In detail:

- **The oscilloscope's UI test (#11092):** it waits for both channels' frequency before it reads the measurements; it read them
  from the run's first microseconds, before a period was recorded, and failed now and then.
