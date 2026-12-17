In detail:

- **The Pages deployment tried once more (#8117):** a deployment stuck on GitHub's side (syncing_files) is cancelled
  after 8 minutes and tried again, both within the deploy job's 20 minutes (a deployment takes 16 to 69 s).
