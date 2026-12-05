In detail:
- test/dev-notes.test.js checks the development build's notes against the 120,000-byte limit with the released versions' tags, as the development build's job has them (Fixes #7252, #7253, #7255): CI's test checkouts fetch no tag, so the script took CHANGELOG.md's newest section (15.30.0) for one not released yet and its "In short" items alone passed the limit; the script's output is still checked against the repository's own tags.
- test/project-profile.test.js expects a new project in today's format, 3 since #7191 (Fixes #7251, #7254), not the literal 2.
