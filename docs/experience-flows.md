Surface
by Benzoic AI

---

# Experience Flows

---

# Purpose

This document defines every major user interaction within Surface.

It answers one question:

> What happens from the moment a developer discovers Surface until a pull request has been successfully reviewed?

This document defines **behavior**, not implementation.

Database schemas, API endpoints and UI components must support these flows—not define them.

---

# Core User

Surface is designed primarily for software engineers reviewing pull requests.

Typical users include:

- Full-stack developers
- Backend engineers
- Startup teams
- Engineering managers
- Open-source maintainers

Users already understand GitHub.

Surface integrates into an existing workflow instead of replacing it.

---

# User Journey Overview

```
Discover Surface

↓

Landing Page

↓

GitHub Authentication

↓

Install Surface GitHub App

↓

Select Repository

↓

Dashboard

↓

Developer Opens Pull Request

↓

Surface Analysis Pipeline

↓

Surface Report

↓

Human Review

↓

Merge
```

---

# Flow 1 — Visitor → User

## Goal

Convert a visitor into an authenticated Surface user.

---

## Entry

The user lands on:

```
surface.benzoicai.com
```

---

## Landing Page

The homepage should communicate three ideas within ten seconds.

1.

Surface reduces review time.

2.

Surface highlights what deserves attention.

3.

Works directly with GitHub.

Nothing else.

---

## Primary CTA

```
Connect GitHub
```

No registration forms.

No email/password.

GitHub is the identity provider.

---

## Authentication

User clicks:

```
Connect GitHub
```

↓

GitHub OAuth

↓

Permissions accepted

↓

Surface creates account

↓

Redirect

```
Dashboard
```

---

## Success Criteria

The user reaches the dashboard without configuration friction.

---

# Flow 2 — GitHub App Installation

## Goal

Give Surface permission to analyze repositories.

---

## Dashboard

Initially:

```
No repositories connected.

Install the Surface GitHub App.
```

Primary button:

```
Install GitHub App
```

---

## GitHub Installation

GitHub asks:

```
Which repositories?
```

User chooses:

- All
or

- Selected repositories

---

For an existing installation returning with `setup_action=update`, Surface synchronizes
the updated installation, verifies selected repository and pull-request access, activates
repositories within the plan limit, and returns the signed-in owner to the dashboard.
If verification fails or the plan limit is exceeded, Surface returns the owner to
repository onboarding. New installations continue through repository verification
before dashboard access.

## Installation Complete

GitHub redirects back to Surface.

Surface verifies installation.

Dashboard refreshes.

---

## Success Criteria

Repositories become visible inside Surface.

---

# Flow 3 — Repository Selection

## Goal

Allow users to choose repositories for analysis.

---

Dashboard displays:

```
Repositories

✓ api-server

✓ frontend

✓ mobile
```

Selecting a repository opens:

Repository Overview.

---

Repository Overview displays:

Open Pull Requests

Recent Reports

Review Statistics

Surface Trends

---

# Flow 4 — Pull Request Created

## Trigger

Developer opens a Pull Request.

No manual action required.

GitHub sends webhook.

Surface begins processing automatically.

---

Pipeline

```
GitHub

↓

Webhook

↓

Fetch Diff

↓

Static Analysis

↓

Context Collection

↓

Risk Engine

↓

AI Analysis

↓

Surface Report
```

The user never manually uploads code.

---

# Flow 5 — Surface Analysis

## Stage 1

Collect metadata.

Repository

Branch

Author

Changed files

Commits

Labels

---

## Stage 2

Diff parsing.

Determine:

Files changed

Lines changed

Functions modified

Imports

Dependencies

Configuration changes

---

## Stage 3

Risk engine.

Surface evaluates:

Authentication

Permissions

Database

Infrastructure

Public APIs

Secrets

Configuration

Business logic

State changes

Shared modules

---

## Stage 4

AI reasoning.

Gemini receives:

Repository context

Diff

Risk signals

Static analysis

Historical context

AI produces:

Attention Areas

Reasoning

Suggested review order

Summary

Estimated review effort

---

# Flow 6 — Surface Report

The report becomes available immediately after processing.

---

Header

```
PR #124

Surface Score

8.7

Estimated Review

11 min
```

---

Sections

## Executive Summary

Explain:

What changed.

Why it matters.

---

## Attention Areas

Example:

```
Authentication logic

HIGH

Reason:

Permission checks changed.
```

---

```
Database migration

MEDIUM

Reason:

Schema modification.
```

---

```
API contract

MEDIUM

Reason:

Public response changed.
```

---

## Suggested Review Order

Instead of:

Review files alphabetically.

Surface recommends:

```
1 Authentication

2 API

3 Database

4 Everything else
```

---

## Review Compression

Display:

```
427 lines changed

↓

Review these 41 lines first.
```

This is Surface's defining moment.

---

# Flow 7 — Human Review

Surface stops here.

The engineer now reviews the highlighted areas.

Surface does not:

Approve PRs.

Reject PRs.

Merge code.

Rewrite code.

Human judgment remains the final authority.

---

# Flow 8 — Dashboard

The dashboard becomes the user's home.

It answers:

"What deserves my attention today?"

---

Widgets

Attention Queue

Recent Pull Requests

Repositories

Average Surface Score

Review Time Saved

---

Primary Action

Click a Pull Request.

Never:

"Ask AI."

---

# Flow 9 — Historical Review

Users may revisit previous reports.

Repository

↓

Pull Requests

↓

Surface Reports

↓

Previous Analysis

This allows trend tracking.

---

# Flow 10 — Notifications (Future)

Surface detects:

High-risk PR.

Notification:

```
Authentication changes detected.

Surface Score: 9.4
```

Notification channels:

GitHub

Slack

Email

---

# Flow 11 — Team Collaboration (Future)

Engineering manager views:

Repository health.

Review bottlenecks.

High-risk repositories.

Average review duration.

Surface Score trends.

Individual engineer performance is **not** ranked.

Surface should improve collaboration, not create surveillance.

---

# Error States

## Repository Removed

Display:

```
Repository no longer available.
```

Provide reconnect option.

---

## GitHub Offline

Display:

```
GitHub is temporarily unavailable.

We'll retry automatically.
```

---

## Analysis Failed

Display:

```
Surface couldn't complete this analysis.

Retry Analysis
```

Never expose raw stack traces.

---

## AI Timeout

Fallback.

Surface still returns:

Static analysis.

Risk engine output.

Basic prioritization.

AI should enhance the experience—not be a single point of failure.

---

# Empty States

## No Repositories

```
Connect your first repository.
```

---

## No Pull Requests

```
No active pull requests.

We'll analyze new PRs automatically.
```

---

## No Reports

```
Reports will appear after your first pull request.
```

---

# UX Principles

Every interaction should reduce cognitive load.

The user should always know:

- What happened
- Why it happened
- What to review next

Surface never overwhelms users with unnecessary information.

If a screen cannot answer:

> "What deserves my attention?"

then it should be redesigned.

---

# Success Metrics

A successful user session ends when:

- GitHub is connected.
- Repository is installed.
- A pull request is analyzed.
- A Surface Report is generated.
- The engineer understands exactly where to focus.

Surface has achieved its purpose when a developer thinks:

> "I know where to start reviewing."

rather than:

> "Where do I even begin?"
