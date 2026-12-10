In short:

- **Add Source:** its page is now *New or Imported Source*, in its title and in its steps on the left, since it has both a New Source and an Import Files tab; the list of source types no longer touches the File name row below it.

In detail:

- **Add Source's page named for both its tabs; its File name apart from the list (#8036, the maintainer's):** ISE's *Select Source Type* named the New Source tab only; the page, its step on the left and the step a wizard opened from it lists first are now *New or Imported Source* (Portuguese *Fonte Nova ou Importada*), a noun phrase as the other wizards' steps (*Inputs and Outputs*, *Name and Language*), naming the two tabs without repeating the dialog's title. The File name row 14 px below the list of source types (it touched it), the Import Files tab's height following so the dialog keeps its size between the tabs (it was 32 px shorter). The specification (PROJECT.md) and the user's guide (designing.md, features.md). Tests: UI add-source-heading (the title and the steps on both tabs, the gap, the dialog's height, Portuguese); the UI tests that read the page's title or its steps follow the new name.
