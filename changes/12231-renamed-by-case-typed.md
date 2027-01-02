In short:

- **A shared text an editor renames by its case alone as they type in it:** the last characters typed are in the file. Before, the
  owner's page could save its older text over them.

In detail:

- **A text renamed by its case alone, just typed in (#12231):** the owner's open editor of it, which had not the last change that came
  with the rename, is not saved over the file any more: it takes the shared text, and the owner is asked nothing. What the owner types
  meanwhile is in the file too, under the name that stays.
  The same when the owner opens the text just as it is renamed, or stops sharing then.
