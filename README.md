# Yes-or-No

A personal agent that finds one thing worth doing, drafts it, and waits for your yes before acting.
Built for Fly.io Hack-mas (26 December 2026 to 1 January 2027).

## Objective

Submit a working entry before 2 January 2027, 08:59 Europe/Paris (before midnight PST on 1 January).

## Decisions

1. One loop only: watch public sources, pick one item, draft the action, wait for approval on a web page, execute (for example open a GitHub issue in a demo repository).
2. New code written during Hack-mas. No code copied from private systems.
3. Out of scope: task board, multiple agent profiles, mail, CRM, chat integrations, any personal or client data.
4. Runs on a Fly.io Sprite and uses at least one Sprites connector: GitHub limited to the demo repository, or "Custom API" with a token limited to it.
5. The demo page is public read-only. Only the owner can approve, so visitors cannot spend model quota or trigger actions.
6. Budget: 0 € targeted, Fly Free plan, 5 $ spend limit on the Sprite (not a cap on the whole bill). Existing model subscription, no paid API key.
7. Box partner prize: only if the loop already works.
8. Working name "Yes-or-No" (agent's choice).
