In detail:

- Exact resynthesis (#7472, after #7336): the first mapping runs each flow under collapse-cone's time limit (a flow that passes it skipped), so LEKO(G1296) and LEKU-CB are measured; the review's logic section completes its table (G1296 0.7%, LEKU-CB 7.4%). `scripts/collapse-cone.mjs` exports its time-limited Yosys run.
