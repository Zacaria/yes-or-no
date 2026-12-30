# Decisions

Scope agreed before the first line of code, 29 December 2026.

1. One loop only: watch public sources, pick one item, draft the action, wait for approval on a web page, execute (for example open a GitHub issue in a demo repository).
2. New code written during Hack-mas. No code copied from private systems.
3. Out of scope: task board, multiple agent profiles, mail, CRM, chat integrations, any personal or client data.
4. Runs on a Fly.io Sprite and uses at least one Sprites connector: GitHub limited to the demo repository, or "Custom API" with a token limited to it.
5. The demo page is public read-only. Only the owner can approve, so visitors cannot spend model quota or trigger actions.
6. Budget: 0 € targeted, Fly Free plan, 5 $ spend limit on the Sprite (not a cap on the whole bill; set to 0.90 $: on 29 December the billing page showed only the 1 $ welcome credit, not the 5 $ monthly allowance, and using up the credit can move the account to a paid plan). Existing model subscription, no paid API key.
7. Box partner prize: only if the loop already works.
8. Working name "Yes-or-No" (agent's choice).
9. Approved issues go to a separate repository, `yes-or-no-inbox`, so the connector never has access to this code.
10. The answer page has no password of its own: it is a private Sprite service, and Fly.io signs the owner in before a request reaches it.

## Parallel Worlds, 30 December 2026

The owner approved it ("it could even be interesting to keep for ourselves afterwards, so go ahead"). The agent chose what to simulate: a toy forest fire, and a firebreak that keeps as many trees as possible while cutting as few as possible.

11. A reusable engine without a screen: one initial forest, one rule, one list of gestures, two futures (with and without the firebreak) that share the seed, the wind, the fire start and every gesture.
12. The model only proposes a rectangle to cut, at most two cells thick, checked before use. No generated code runs. The engine counts the result; the model does not.
13. A forest run writes one JSON file and nothing else: no draft, no GitHub call. The connector stays reserved for a private yes. No public route can start a run.
14. No new spending: the 0.90 $ limit stays, and the demo uses one model call.

The owner then chose the screen: the isometric pixel-art islands of the first mockup, with softer colours.

15. The two islands are the home page, because they show a yes and a no at a glance. The previous page moves to `/morning`, unchanged except for a link back.
16. The home page plays the committed record. The visitor's own fires live in a separate tab, on other forests, with a fixed firebreak that no model picked.
