# How the pieces fit

Python 3 standard library only. No dependency, no build step.

| Process | Port | Who can open it | What it can do |
|---|---|---|---|
| `python3 web.py public` | 8080 | anyone | `GET` and `HEAD` only, opens the database read-only |
| `python3 web.py desk` | 3000 | Fly.io signs the owner in before the request arrives | read, decide, look again |
| `python3 agent.py look` | none | started by a daily Sprites automation, or by the desk | read the sources, ask the model, save one draft |

The model has no tools. It receives links as text and returns one JSON object. It cannot reach the connector.
Only `agent.decide()` calls the connector, and only for a draft whose status is `waiting`.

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
    "sources": [{"name": "Hacker News", "count": 40}, {"name": "Lobsters", "count": 25}]
  },
  "waiting": {
    "id": 3, "at": "2026-12-30T07:00:31Z", "source": "Hacker News",
    "title": "Title of the link it kept", "url": "https://example.com/post",
    "why": "One or two sentences.", "issue_title": "Try X on a small page", "issue_body": "Markdown"
  },
  "history": [
    {"id": 2, "at": "...", "decided_at": "...", "source": "Lobsters", "title": "...", "url": "...",
     "why": "...", "issue_title": "...", "choice": "yes", "result_url": "https://github.com/.../issues/4"}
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
