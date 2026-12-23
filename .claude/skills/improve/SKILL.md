---
name: improve
description: One round of making DORD measurably better, picking a goal, measuring, fixing, proving it and writing down the lesson. Use when asked to improve the site, to run the improvement round, or when a scheduled run says so.
---

One round = one number moved. Not a tidy-up of everything you notice.

1. **Pick the goal.** Take the first open line of `docs/SCOREBOARD.md`. If Yann named one, use his.
2. **Measure first.** Run the command on that line and write today's number down. If the goal is already met, tick it, raise it or move to the next line.
3. **Find the cause** before changing anything. One cause, with evidence (`file:line`, a measurement, a page).
4. **Fix the cause** in the smallest change that moves the number. Don't do more than the goal asks. Something else you spot goes on the scoreboard as a new line, not in this PR.
5. **Prove it.** Same command, new number. Then `npm run check` and the `verify` skill. If the number didn't move, revert, and write down what you learned.
6. **Keep it fixed.** Add the check that fails if the number slips back, where a script can.
7. **Write it down.** Update the line on the scoreboard (before → after, PR). If Yann had to correct you during the round, follow "When Yann corrects you" in `CLAUDE.md`.
8. Open the PR and merge or wait as `REVIEW.md` says. Report in three lines: the number before and after, what changed, what you'd do next.

Stop and tell Yann when two rounds in a row move nothing, or when the next line needs him (an account, a taste call, money).
