In short:

- **A bench whose save is refused is not taken as saved:** closing it asks, and a process does not run on the older file.

In detail:

- **A refused save is an unsaved document (#9296):** a bench changed on disk meanwhile, or whose change cannot be planned,
  made `flushDoc` answer that it was saved: Close lost the edits without asking, and a process, a commit or an export went
  on with the older file. The newer file is now written over only when the user says so (Ctrl+S once the refusal was said,
  Keep the Editor's); before, any save after the refusal, an autosave's too, wrote over it. The autosaves say it once.
