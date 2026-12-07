# @silinx/xc16's changelog fragments

What changed in @silinx/xc16 since its last release, one file per change, in the format of Silinx's fragments
([changes/README.md](../../../changes/README.md): `<issue>-<slug>.md`, an optional "In short:" for what the package's
users notice, the "In detail:" items naming the issue). A pull request that changes the package
(`packages/silinx-xc16`) adds its fragment here; it adds one to Silinx's `changes/` too when the IDE's users notice it.

A release of the package assembles them into [CHANGELOG.md](../CHANGELOG.md) and deletes them:
`node scripts/changelog-release.mjs <version> --package silinx-xc16`, then
`npm version <version> -w @silinx/xc16 --no-git-tag-version` and
`node scripts/sync-version.mjs --package silinx-xc16`; then the tag `silinx-xc16-v<version>`, which
.github/workflows/silinx-xc16.yml builds, checks and publishes on npm.
