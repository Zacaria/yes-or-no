# Contributing

Run `python3 -m unittest` before opening a pull request. Describe the change and how you tested it.

Use Conventional Commits for commit messages and pull request titles: `type(scope)!: subject`. Scope and `!` are optional; use a nonempty subject. For example:

- `feat: add a morning summary`
- `fix: prevent duplicate issues`

## Checks on pull requests

Every pull request runs the tests and checks its title, each commit message and the code. Run the code checks locally with [uv](https://docs.astral.sh/uv/) and Node.js:

```sh
uvx ruff@0.17.8 check .
npx --yes @biomejs/biome@2.6.12 lint .
```

Optional: install [lefthook](https://lefthook.dev/) and run `lefthook install` once in your clone. It then checks the message and the staged files on each commit, and all the code on each push.
