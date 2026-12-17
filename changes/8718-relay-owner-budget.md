In detail:

- **The relay's owners wait in a budget of their own (#8718):** the server's relay counts the connections that carry a
  token (an owner's, a meeting's host) apart from the followers' in its limit per address, so another user of the same
  computer holding idle followers on 127.0.0.1 no longer makes Share Project fail with "too many connections starting".
