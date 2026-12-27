In detail:

- **The private data check opens Brotli files (#11247):** `scripts/check-private-data.mjs` reads what a `.br` holds, as it does a `.gz`, in
  a folder, in a zip and in the history, and refuses one that does not decompress. It read the compressed bytes of the release zip's device
  descriptions (#11182) as text, some of which looked like a home folder's name by chance, and stopped the development build. Tests: private-data.
