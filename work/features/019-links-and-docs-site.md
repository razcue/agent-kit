---
status: done # in-progress | parked | done
---
# Issues found installing the kit in the portfolio
Assumed business rules: none
- [x] `init`/`upgrade`: a CLAUDE.md ↔ AGENTS.md link becomes two files; `doctor` reports it (setup.R4)
  - evidence: test/claude-link.test.mjs, 4 tests
- [x] `work/BOARD.md` in `.prettierignore`
- [x] GitHub Pages: `og:image` with the base path once (website.R1.S4); the root sent visitors to `/en/`, a 404 (channels.R2.S3); favicon under the base path after hydration too
- [x] Home page: search data loads when the search opens; names for the menu and language buttons; contrast; list items
  - evidence: Lighthouse mobile on a local copy of the build, see the numbers below; search, menu, language switch and Escape tried in Chrome

| Median of 3 alternating runs | Before | After |
|---|---|---|
| Performance | 80 | 84 |
| Accessibility | 87 | 100 |
| Blocking time | 870 ms | 660 ms |
| Size | 1,089 KiB | 524 KiB |

Left: the remaining blocking time is Vue starting up the whole page (Docus and Nuxt UI). On the inner pages, Docus's "copy page" menu button has no name and axe reports two of its landmarks.
