In detail:

- **CI: a stalled browser install's retry no longer fails on dpkg's lock (#8563):** the WebKit and browsers jobs stop an
  install that stalls at 10 minutes and run it once more (#2921); `timeout` stopped `npx`, not the `apt-get` Playwright
  ran as root, which kept dpkg's lock, so the retry's `dpkg --configure -a` failed at once. The stalled `apt-get` is now
  stopped and waited for (no `apt-get` or `dpkg` left) before dpkg's repair and the second attempt.
