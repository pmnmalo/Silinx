In detail:

- **git-sign-out's UI test, its click lost on a slow runner (#8594):** the Collaboration page's command is clicked again
  while its dialog is not shown (a redraw between the wait and the click lost it), its dialog waited for there.
