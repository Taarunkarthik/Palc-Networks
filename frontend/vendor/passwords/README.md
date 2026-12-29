Word lists used when someone chooses a password. The server reads `common-passwords.txt`, and the browser loads both.

- `common-passwords.txt` holds the entries of 8 or more characters from `100k-most-used-passwords-NCSC.txt` in [SecLists](https://github.com/danielmiessler/SecLists), in lower case, sorted and without repeats. These passwords appeared in public data breaches, so expect offensive words. The SecLists licence is in `LICENSE_SECLISTS`.
- `words.txt` is based on the [EFF short word list](https://www.eff.org/dice) by the Electronic Frontier Foundation, used under [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/). Words that do not suit a workplace were removed.

Nothing is looked up online. To update the first list, download the source file again and apply the same steps.
