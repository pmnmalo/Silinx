In short:
- Check for Updates compares against Silinx's own latest release, not another release of the repository (the MicroPython build, a package's).

In detail:
- The update check (at start-up and Help ▸ Check for Updates…) takes Silinx's newest vX.Y.Z release (#7537): GitHub's Latest when its tag is Silinx's, else the newest of Silinx's own in the repository's list of releases, no draft nor prerelease (core/silinx-release.js, loaded when the check runs, not at start-up); none there, it says so ("no Silinx release found on GitHub", in Portuguese too). Before, the Latest release was the MicroPython build's (micropython-wasm-v1.29.0-1), and a new Silinx release published before another package's release was never offered.
