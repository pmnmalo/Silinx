In detail:

- **CodeQL's analysis has 60 minutes instead of 30 (#11864):** the nightly analysis of `main` was cut at its limit, and left no result; it takes 20 to 30 minutes, by the runner GitHub gives it. A release's analysis has the same limit.
