# How the pieces fit

Python 3 standard library only. No dependency, no build step.

| Process                 | Port | Who can open it                                       | What it can do                                                   |
| ----------------------- | ---- | ----------------------------------------------------- | ---------------------------------------------------------------- |
| `python3 web.py public` | 8080 | anyone                                                | `GET` and `HEAD` only, opens the database read-only              |
| `python3 web.py desk`   | 3000 | Fly.io signs the owner in before the request arrives  | read, decide, look again                                         |
| `python3 agent.py look` | none | started by a daily Sprites automation, or by the desk | read the sources, ask the model, save one draft                  |
| `python3 agent.py fork` | none | started by the owner, from a shell                    | ask the model where to cut, simulate both forests, save one file |

The model has no tools. It receives links as text and returns one JSON object. It cannot reach the connector.
Only `agent.decide()` calls the connector, and only for a draft whose status is `waiting`.

## Public pages

| Address       | What it shows                                         | What it reads                                                      |
| ------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| `/`           | the recorded forest run on two islands, and a sandbox | `code_repo` from config for the code link, then `/world.json` only |
| `/morning`    | the draft that waits and the past answers             | `/state.json`                                                      |
| `/world.json` | `docs/example-world.json`, as committed               | nothing else                                                       |

`/` opens no database and calls no model, so the replay still works when Claude Code is signed out.
On `/`, a visitor's yes or no stays in the browser: it keeps one island and sends nothing. The desk has neither `/morning` nor `/world.json`.

## Draft statuses

`waiting` -> `sending` -> `yes` (the issue exists), or `waiting` -> `no`.
If GitHub refuses or does not answer, the draft goes back to `waiting` with an error.
At most one draft waits at a time. While one waits, a look stops before calling the model.

## State

`GET /state.json` on both ports:

```json
{
  "code_url": "https://github.com/Zacaria/yes-or-no",
  "inbox_url": "https://github.com/Zacaria/yes-or-no-inbox/issues",
  "looking": false,
  "last_look": {
    "at": "2026-12-30T07:00:04Z",
    "sources": [{ "name": "Hacker News", "count": 40 }, { "name": "Lobsters", "count": 25 }]
  },
  "waiting": {
    "id": 3,
    "at": "2026-12-30T07:00:31Z",
    "source": "Hacker News",
    "title": "Title of the link it kept",
    "url": "https://example.com/post",
    "why": "One or two sentences.",
    "issue_title": "Try X on a small page",
    "issue_body": "Markdown"
  },
  "history": [
    {
      "id": 2,
      "at": "...",
      "decided_at": "...",
      "source": "Lobsters",
      "title": "...",
      "url": "...",
      "why": "...",
      "issue_title": "...",
      "choice": "yes",
      "result_url": "https://github.com/.../issues/4"
    }
  ]
}
```

`last_look` and `waiting` can be `null`. A source that failed has `"count": null`.
`history` is newest first, 20 at most; `result_url` is `null` for a no.
The desk adds three private fields: `last_look.error`, `waiting.error` (text or `null`) and `history[].comment`.

## Desk actions

- `POST /decide` with `{"id": 3, "choice": "yes", "issue_title": "...", "issue_body": "...", "comment": ""}`.
  200 with the new state. 409 if the draft was already decided. 502 if GitHub refused; the draft still waits.
- `POST /look` with `{}`. 202 with the new state. 409 if it is already looking or a draft waits.
- Errors are `{"error": "sentence for the owner"}`.
- Both need `Content-Type: application/json` and an `Origin` whose host is the request's `Host`.

## Parallel Worlds

`worlds.py` is the engine: pure functions, no network, no database. The same input always gives the same output.

- `forest(seed)` builds the initial map: 22 rows of 30 cells, `T` tree, `.` ground, `~` water.
- `simulate(grid, seed, wind, gestures, cut)` runs one future on its own copy of the trees.
- `compare(seed, wind, gestures, cut)` runs both futures and returns the record below.
- `python3 worlds.py replay FILE` computes a saved record again and fails on any difference.

Rule 1: a tree burns for 4 ticks. Each tick it may light its 8 neighbours, more likely downwind, and rarely throws an ember 3 or 4 cells ahead. Each roll depends only on the seed, the two cells and the age of the fire, so the two futures differ only because of the cut: every tree burned with the firebreak also burns without it.

The scenario (`seed`, `wind`, `gestures`, the owner's `wish`) is in `config.json` under `forest`.

`agent.py fork` validates the seed, wind and ignition gestures before calling the model. It then asks the model once for a rectangle `{x0, y0, x1, y1}` (inclusive, at most 2 cells thick, never on a cell that gets lit) and a sentence saying why. An invalid answer stops the run; there is no retry. The record is saved as `worlds/<UTC time>.json` next to the database (`data/worlds/` by default).

## Record

`docs/example-world.json` is a real run made on the Sprite, and the one `/` plays. No route serves the other runs saved in `data/worlds/`.

| Field                        | Meaning                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `rule`                       | version of the rule; replay refuses another one                                 |
| `seed`, `wind`               | `wind` is `N`, `E`, `S` or `W`, the way the fire is pushed                      |
| `gestures`                   | `[{"tick": 0, "ignite": [x, y]}]`, applied to both futures                      |
| `forest`                     | the initial map, 22 strings of 30 characters                                    |
| `cut`                        | `{x0, y0, x1, y1}`, the rectangle cut before tick 0 in the second future        |
| `why`                        | the model's sentence; it is text, not a fact checked by the engine              |
| `wish`                       | the owner's preference given to the model                                       |
| `worlds.whole`, `worlds.cut` | `trees`, `cut`, `burned`, `standing` (= `trees` - `cut` - `burned`), and `fire` |

`fire[t]` lists the cells that catch at tick `t`, each as `y * 30 + x`. A screen plays it without knowing the rule: a cell burns from its tick for 4 ticks, then is ash. Trees inside `cut` are stumps in the second future.

`static/worlds.js` plays these lists and never recomputes the recorded run. The "Your own fire" tab grows other forests in the browser with the same rule but its own rolls, so its forests and results are not those of `worlds.py`.
