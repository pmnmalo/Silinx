In short:
- Add Source has its list of steps on the left again, as the wizards have: Select Source Type, then a module's Define Module; a wizard opened from it lists Select Source Type first, then its own steps, so the two read as one.

In detail:
- Add Source's steps list on the left again (#7794, the maintainer's): the wizards' look, the Silinx title and the steps, the one shown highlighted (Select Source Type, a Module (HDL)'s Define Module, a Test Bench's Associate Source); the one panel of #7615 kept (the File name on it, no Location, no Language). The wizard driver's `steps: false` removed; a wizard opened by Add Source (its `back`) lists Add Source's step, Select Source Type, before its own, done. The user's guide (designing.md, features.md). Tests: UI add-source-steps (Portuguese), and the UI tests of Add Source and the wizards that read the steps list.
