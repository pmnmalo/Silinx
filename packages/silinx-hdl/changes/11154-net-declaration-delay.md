In detail:

- **`wire #5 w = a;` (#11154)**: the delay of a net declaration assignment, for each net of the declaration (IEEE 1800-2017, 10.3.3); one, two or three delays, as an `assign`'s. A net's own delay, with no value, is an error with its reason.
