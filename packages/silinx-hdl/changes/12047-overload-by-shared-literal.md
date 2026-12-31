In detail:

- **A call of an overloaded function whose arguments are literals of several enumerations (#12047)** is of the function that gives the type expected (IEEE
  1076-1993, 10.5), calls inside calls too, a boolean's in a
  condition, an integer's in a count, an index and a bound, the other side's in a comparison; an error where nothing says which.
- **An aggregate's choices are of the array's index type (#12067)** in the choice of an overloaded function, and an `&` of vectors may be an array of them, by
  the array expected or where one function alone takes it.
