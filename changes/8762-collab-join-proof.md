In detail:

- **Live sharing: a join answered only once the follower shows it holds the link's key (#8762):** the owner sends a
  joining follower a one-time challenge sealed with the link's key, and answers the join (the whole project) once the
  follower's presence carries it back; a follower that has not within 15 s is dropped by the room, told why, so a
  shared project's id alone no longer makes the owner send the project, nor holds a follower's place.
