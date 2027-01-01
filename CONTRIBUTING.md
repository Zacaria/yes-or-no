# Contributing

Run `python3 -m unittest` before opening a pull request. Describe the change and how you tested it.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report vulnerabilities as described in the [security policy](SECURITY.md).

Use Conventional Commits for commit messages and pull request titles: `type(scope)!: subject`. Scope and `!` are optional; use a nonempty subject. For example:

- `feat: add a morning summary`
- `fix: prevent duplicate issues`

## Checks on pull requests

Every pull request runs the tests and checks its title, each commit message, the code and the workflows. Run the code checks locally with [uv](https://docs.astral.sh/uv/) and Node.js:

```sh
uvx ruff@0.17.8 check .
uvx ruff@0.17.8 format --check .
npx --yes @biomejs/biome@2.6.12 ci --error-on-warnings .
uvx --from actionlint-py==1.7.12.25 actionlint
```

A warning fails these checks. To format the code, run `uvx ruff@0.17.8 format .` and `npx --yes @biomejs/biome@2.6.12 format --write .`.

The same checks run on every push to `main`.

Optional: install [lefthook](https://lefthook.dev/) and run `lefthook install` once in your clone. It then checks the message on each commit, formats and checks the staged files, and checks all the code on each push.

## Releases

Add the new version to `CHANGELOG.md`, here `0.2.0`:

```sh
git fetch --tags
echo '{"version":"0.2.0"}' > /tmp/version.json
npx --yes --package conventional-changelog@8.1.3 --package conventional-changelog-conventionalcommits@10.4.3 \
  conventional-changelog -p conventionalcommits -c /tmp/version.json
```

The new section lands above the title: move `# Changelog` back to the first line. Once the change is merged, publish the release with `gh release create v0.2.0 --generate-notes`.
