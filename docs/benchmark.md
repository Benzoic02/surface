# Development Benchmark

The development-only `POST /api/dev/benchmark` endpoint evaluates real GitHub pull requests without writing to application tables. It uses the authenticated GitHub integration when present, otherwise `GITHUB_BENCHMARK_TOKEN`.

Copy the structure in `benchmarks/manifest.example.json` into an operator-owned manifest. Each entry requires a category and a manually supplied `humanDecision`. Supported categories are `security`, `auth`, `api`, `backend`, `dependency`, `configuration`, `database`, `ui`, `refactor`, `documentation`, `tests`, and `mixed`.

`humanChangeUnits` is optional and identifies a changed hunk by file path and optional line range. Its labels are not read by Surface until after deterministic analysis and Review Decision evaluation have completed.

The response contains one complete record per PR and a report with PR-decision agreement, Recall@1/3/5/10, ranking quality, false-positive and false-negative rates, line-based attention compression, and evidence-backed failure groups. `percentHumanImportantLinesSurfaced` is `null` until the manifest contains at least one human-important change-unit label; it is never estimated from PR-level labels.

Run an initial set of at least 20 real PRs covering the required categories before considering calibration. Preserve the raw baseline response. Any later calibration must be a separately recorded deterministic rerun that names the observed failures, affected PRs, expected tradeoff, and before/after metrics. Do not add a regression fixture until a real observed failure has been reduced to a non-sensitive structural representation.