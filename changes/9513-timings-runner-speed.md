In detail:

- **The tests' timings no longer take a runner's speed for their files' weight (#9513):** `scripts/update-test-timings.mjs`
  corrects each part's times by the median of its files' times over those of before, back to the run's own factor (the
  median of its parts'), so a change that makes every file slower still shows; it prints the factors.
