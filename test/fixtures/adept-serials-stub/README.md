A stand-in adepttool tree for `server/adept-serials.js` (#8484): `venv/bin/python` answers `python -c` (its READ_SERIALS) with
$FAKE_ADEPT_SERIALS (its JSON line), logs its call to $FAKE_PROG_LOG; `src/basys2_prog.py` is there only so that
`server/programmer.js adepttoolPaths` takes the folder for adepttool's.
