## Add youhuen/dsh-companion-suite

> 历史存档：本文件是 2026-12-29 提交 awesome-dsh-plugin PR #27923 时的正文；该 PR 已于 2026-12-29 19:53:54 UTC 合并，条目已进入上游 `main`。下方 `0.1.1` 是提交时最新已发布版本，未改写为待发布的 `0.1.2`。

- Repository: https://github.com/youhuen/dsh-companion-suite
- npm package: [`dsh-companion-suite@0.1.1`](https://www.npmjs.com/package/dsh-companion-suite/v/0.1.1) (published by the repository owner; latest published version)
- Category: `fun`
- One new entry file: `data/plugins/youhuen__dsh-companion-suite.yml`; generated READMEs are not edited by hand.

### What it does

`dsh-companion-suite` is one installable DSH bundle that ships its own behaviour:

- a sidebar dialogue bubble panel (our own `dsh-dialogue-viewer` code with session rebinding and failed-draft resend);
- a single `cloudmusic_player` tool extending the MIT-licensed `dsh-cloudmusic-player@0.6.2` base by jx70 with real NetEase Cloud Music search, name-based playback with ambiguous-match confirmation, read-only recommendations, and listen-along change events (on by default, in-memory only, with a toggle button in the floating player panel and a `defaultEnabled:false` opt-out). `lib/discover.mjs`, `lib/listen.mjs`, and `lib/listen-route.mjs` are our new modules; upstream notices are kept.

No other third-party plugin is re-uploaded under our account; `@takboo/dsh-coopanion@0.4.27` stays a locked upstream npm dependency and its restricted artwork is not redistributed. Optional speech/TTS models and personal plugins are not bundled.

### Checklist

- [x] Repository is public and at least one day old (created 2026-12-27; over 1.8 days old at submission)
- [x] `dsh.bundle` declared in `package.json` with `cordis.patch.yml`
- [x] Repo topic `dsh-plugin` added
- [x] npm tarball verified installable from registry; `repository` points to this repo
- [x] `pnpm run verify:pack` clean; no `.git`, secrets, personal paths, models, or restricted artwork in the tarball
- [x] Only this entry file is added; README files untouched

Source, license (`AGPL-3.0-or-later`, with upstream MIT notices retained) and model/optional-addon inventory: see `THIRD_PARTY_NOTICES.md`, `docs/SOURCES.md`, `docs/MODELS.md`, and `docs/OPTIONAL_ADDONS.md` in the repository.
