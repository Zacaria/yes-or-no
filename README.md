<p align="center"><img src="docs/img/gate.gif" alt="Links arrive, one becomes a paper slip and stops at a closed barrier. A yes lifts the barrier." width="100%"></p>

<h1 align="center">Yes-or-No</h1>

<p align="center"><b>My agent finds things to do. It can't do them until I say yes.</b><br>
Every morning, it looks for one thing I could try in about an hour. A yes adds a GitHub issue to my to-do list (public when the inbox is public); a no creates no issue. The agent remembers my answer for its next picks. Saying yes installs or runs nothing.</p>

<p align="center"><a href="https://yes-or-no-carjs.sprites.app"><b>Live demo</b></a> · <a href="https://yes-or-no-carjs.sprites.app/morning">The morning page</a> · <a href="#install">Install</a> · <a href="#what-happens-each-morning">How it works</a> · <a href="docs/contract.md">Contract</a> · <a href="docs/decisions.md">Decisions</a> · <a href="https://github.com/Zacaria/yes-or-no-inbox/issues">Inbox</a></p>

## Install

You need a Fly.io account, [flyctl](https://fly.io/docs/flyctl/install/) 0.5.34 or later, a Claude subscription and a GitHub repository to receive the issues.

1. Fork this repository. In `config.json`, change `about_me`, `sources`, `inbox_repo` and `code_repo`.
2. Create the Sprite, both web pages and the daily run:

   ```sh
   fly auth login
   ORG=my-org REPO=https://github.com/me/yes-or-no ./deploy.sh
   ```

3. Sign Claude Code in on the Sprite: `fly sprites console -o my-org -s yes-or-no`, then `claude auth login`.
4. Create a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new) limited to the inbox repository, with the single permission **Issues: read and write**.
5. In the Fly.io dashboard, open **Connectors**, add a **Custom API** and grant it to Sprites whose name starts with `yes-or-no`:

   | Field    | Value                                                |
   | -------- | ---------------------------------------------------- |
   | Name     | `yes-or-no-github`                                   |
   | Base URL | `https://api.github.com`                             |
   | Token    | the one from step 4, sent as `Authorization: Bearer` |

The token goes in the dashboard, never on the Sprite. Run `./deploy.sh` again to update.

## What happens each morning

1. A Sprites automation wakes the machine and starts `agent.py look`.
2. It reads the public feeds in `config.json`: Hacker News, Lobsters and a few release pages.
3. Claude keeps one link worth about an hour and drafts the issue. It also reads your last ten answers and their comments.
4. The draft waits. The Sprite goes back to sleep.
5. You open the desk, edit the text if you like, and say yes or no. A yes opens the issue through the connector.

While a draft waits, the agent does not look for another one.

## Why it can't cheat

- **The model has no tools.** It gets links as text and returns one draft. A web page that tries to give it orders can only change the words of a draft you will read.
- **The GitHub key is not on the machine.** The connector holds it, and the token only covers the inbox repository.
- **The public page only reads.** It runs as its own process, with a read-only database and no route that writes. The desk is a private Sprite service: Fly.io checks who you are before the request arrives.
- **One yes, one issue.** Two clicks at once send one request. If GitHub does not answer, the draft goes back to waiting and nothing is retried on its own.

## Two futures of one forest

<img src="docs/img/worlds.png" alt="The same pixel-art forest twice. With the firebreak the fire has stopped; without it two thirds of the trees burned." width="100%">

A toy forest is about to catch fire. The model picks one strip of trees to cut, then the engine burns two copies of the forest, with and without the cut, from the same seed, wind and match. It counts the trees cut, burned and still standing.

```sh
python3 agent.py fork                              # one model call, saves the run under data/worlds/
python3 worlds.py replay docs/example-world.json   # recomputes a real run, no model
```

The [demo's home page](https://yes-or-no-carjs.sprites.app) plays a saved run, and a second tab lets you light your own fires in the browser. In the saved run, the model cut 3 trees and 488 of 495 were still standing, against 169 without the cut.

The model has no tools and only returns a rectangle. A run creates no draft and no issue, and a visitor's answer stays in their browser. [How the record is laid out](docs/contract.md#parallel-worlds).

## Run it on your machine

Python 3.11 or later, nothing to install.

```sh
python3 -m unittest            # no network, no model
python3 agent.py look          # real feeds, uses your Claude Code sign-in
python3 web.py public          # http://localhost:8080, and /morning
python3 web.py desk            # http://localhost:3000, no sign-in: anyone on your network can open it
```

A yes needs the connector, so it only works on a Sprite. Elsewhere the desk says that nothing was sent.

## Objective

Submit a working entry to [Fly.io Hack-mas](https://fly.io/hackmas/) before 2 January 2027, 08:59 Europe/Paris. All the code was written during the event.

What would you let your agent do without asking? [Tell me in an issue.](https://github.com/Zacaria/yes-or-no/issues/new)

## Contributors

<!-- contributors:start -->

<a href="https://github.com/Zacaria"><img src="https://avatars.githubusercontent.com/u/5860751?v=4&s=96" width="48" height="48" alt="Zacaria"></a>
<a href="https://github.com/0xDemigod"><img src="https://avatars.githubusercontent.com/u/98689588?v=4&s=96" width="48" height="48" alt="0xDemigod"></a>
<a href="https://github.com/Rockdrigo0806"><img src="https://avatars.githubusercontent.com/u/125789965?v=4&s=96" width="48" height="48" alt="Rockdrigo0806"></a>
<a href="https://github.com/bdprk"><img src="https://avatars.githubusercontent.com/u/114048701?v=4&s=96" width="48" height="48" alt="bdprk"></a>
<a href="https://github.com/guantalin50-svg"><img src="https://avatars.githubusercontent.com/u/328982454?v=4&s=96" width="48" height="48" alt="guantalin50-svg"></a>

<!-- contributors:end -->

## Releases

Publish GitHub releases with generated release notes:

```sh
gh release create <tag> --generate-notes
```

[MIT](LICENSE)
