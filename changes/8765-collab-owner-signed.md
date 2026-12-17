In detail:

- **Live sharing: the owner's frames signed with the owner's key (#8765):** the owner follows each of its frames with
  its signature with the key its links carry; a follower whose link has that key takes an owner's frame only with its
  signature, so a participant who runs the relay can no longer send frames of its own as the owner's. A follower whose
  link has no owner's key, and a follower of before, take the owner's frames as before.
