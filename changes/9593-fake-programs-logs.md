In detail:

- **The tests' fake editor and fake browser opener write their log whole (#9593):** in a file apart, then renamed. The tests
  read it as soon as it exists, and once in a pull request's check read it still empty.
