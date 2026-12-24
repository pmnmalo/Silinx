/* Words sorted, counted and turned round: strings in RAM and in the program */
#include <xc.h>
#include <stddef.h>
#pragma config FOSC = XT, WDTE = OFF, LVP = OFF
#define WORDS 5
#define LENGTH 8
char words[WORDS][LENGTH];
const char *const source[WORDS] = { "pear", "fig", "apple", "lemon", "banana" };
unsigned char done, vowels, longest; char first[LENGTH], turned[LENGTH];
size_t length(const char *s) { const char *p = s; while (*p) p++; return p - s; }
char *copy(char *to, const char *from) { char *t = to; while ((*t++ = *from++) != 0) ; return to; }
int compare(const char *a, const char *b) { while (*a && *a == *b) { a++; b++; } return (int)*a - (int)*b; }
void sort(void)
{
  unsigned char i, j; char t[LENGTH];
  for (i = 0; i < WORDS - 1; i++)
    for (j = 0; j < WORDS - 1 - i; j++)
      if (compare(words[j], words[j + 1]) > 0) { copy(t, words[j]); copy(words[j], words[j + 1]); copy(words[j + 1], t); }
}
void reverse(char *s) { char *e = s + length(s) - 1; while (s < e) { char c = *s; *s++ = *e; *e-- = c; } }
void main(void)
{
  unsigned char i; const char *p;
  for (i = 0; i < WORDS; i++) copy(words[i], source[i]);
  sort();
  for (i = 0; i < WORDS; i++) {
    if (length(words[i]) > longest) longest = length(words[i]);
    for (p = words[i]; *p; p++) switch (*p) { case 'a': case 'e': case 'i': case 'o': case 'u': vowels++; break; default: break; }
  }
  copy(first, words[0]);
  reverse(copy(turned, words[4]));
  done = 1;
  while (1);
}
