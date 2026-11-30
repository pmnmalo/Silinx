In detail:

- **The git UI test follows the project row's menu (#6582):** test/ui/git.test.js #3534 #4619 expected Store Project in
  a GitHub Repository… right after Share Project…; since #6529 the project row's menu has Save Version… and Versions…
  between them, as that change intended. The test now expects Share Project…, Save Version…, Versions…, Store Project in
  a GitHub Repository…, Git. The app is unchanged.
