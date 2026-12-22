In detail:

- **Joining a shared project as its owner changes it (#9350):** a follower who joined between an owner's frame and its
  signature got the signature alone and was refused, though nothing was forged. A signature that comes first on a
  connection is now left. A frame with no signature, or with another's, is still refused.
