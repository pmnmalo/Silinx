In detail:

- **An emoji replaced by another in a shared file (#9378):** two emojis often share half of their code, and the shared text
  was changed by cutting the character in two, which corrupted it for everyone and in the owner's file. A character is now
  replaced whole.
