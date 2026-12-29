In detail:

- **The CI Mac's virtual machines behind a filter on the Mac itself (#11442):** they start only with Softnet, which lets them
  reach the Internet and the Mac's DNS and nothing else of the Mac, of its network or of a Tailscale network it is in;
  without Softnet none starts, and CI runs on GitHub's machines. The filter inside each machine stays (`scripts/ci-mac/mac.sh`).
