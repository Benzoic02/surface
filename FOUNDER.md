# Surface — Founder Context & Engineering Constitution

Version: 1.0

---

# 1. Project Identity

## Product Name

Surface

## Company

Benzoic AI

## Domain

surface.benzoicai.com

---

# 2. What Is Surface?

Surface is an engineering productivity platform that compresses pull requests into the smallest set of changes that require human judgment.

Surface does not attempt to replace software engineers.

Surface does not attempt to fully automate code review.

Surface exists because modern software development has created a new bottleneck:

Humans no longer struggle to produce code.

Humans struggle to understand, verify, and prioritize the enormous amount of code being produced.

Surface solves the attention problem.

---

# 3. Core Product Philosophy

The fundamental belief behind Surface:

> Human attention is the scarcest resource in software engineering.

A pull request may contain hundreds or thousands of changed lines.

However, only a small percentage of those changes usually contain meaningful risk.

Surface's job is to identify that percentage.

The product should always optimize for:

- Less cognitive load
- Faster understanding
- Better reviewer focus
- Higher confidence decisions

---

# 4. The One Sentence Rule

Every feature must support this statement:

> Surface reduces pull request review time by highlighting the changes that deserve human attention.

If a feature does not support this goal, question whether it belongs in Surface.

---

# 5. What Surface Is NOT

Surface is not:

- A replacement for engineers
- An autonomous code reviewer
- A chatbot inside GitHub
- A generic AI assistant
- A code generator
- A documentation generator
- A bug fixer

Surface does not tell engineers:

"Approve this PR."

Surface tells engineers:

"These are the areas where your judgment matters most."

---

# 6. Target Users

## Primary User

Software engineers.

Especially:

- Startup developers
- Full-stack engineers
- Backend engineers
- Teams using GitHub pull requests daily

---

## Secondary User

Engineering managers.

They care about:

- Review velocity
- Bottlenecks
- Engineering efficiency
- Quality trends

---

## Future Users

Organizations with:

- Large repositories
- Distributed teams
- High PR volume
- Strict review requirements

---

# 7. Product Principles

## Principle 1 — Attention Over Automation

Surface should never attempt to remove humans from the process.

The goal is better human decisions.

---

## Principle 2 — Signal Over Noise

AI creates abundance.

Surface creates compression.

The output should always be:

Less information.

More useful information.

---

## Principle 3 — Explain Before Suggesting

Surface must explain:

- Why something matters
- Why it was highlighted
- What changed
- What risk exists

Do not provide unexplained scores.

---

## Principle 4 — Trust Is Everything

A wrong recommendation damages the product.

Surface must prefer:

"Needs review"

over:

"Definitely wrong"

when uncertain.

---

## Principle 5 — Beautiful Software Builds Trust

Surface operates in a technical environment.

The UI must feel:

- Precise
- Calm
- Professional
- Fast

References:

- Linear
- Vercel
- GitHub
- Raycast

Avoid:

- Flashy AI aesthetics
- Excessive gradients
- Chatbot-style interfaces

---

# 8. Technical Philosophy

## General Rule

Prefer simple, maintainable systems.

Do not introduce complexity without necessity.

---

# Technology Stack

## Frontend

Framework:

Next.js

Language:

TypeScript

Styling:

Tailwind CSS

Component System:

shadcn/ui

Icons:

Lucide React

---

## Backend

Primary:

Next.js backend capabilities

Future:

Dedicated services only when required.

---

## Database

PostgreSQL

ORM:

Prisma

---

## Authentication

GitHub OAuth

Auth.js

---

## AI

Primary:

Gemini Flash

Secondary:

OpenAI / other models when justified

---

## Hosting

Frontend:

Vercel

Database:

Managed PostgreSQL provider

---

# 9. Architecture Rules

## Rule 1

Do not create unnecessary microservices.

A monolith is preferred until scale requires separation.

---

## Rule 2

Avoid unnecessary dependencies.

Every dependency creates:

- Security risk
- Maintenance cost
- Complexity

Before adding a package ask:

"Can this be solved with existing tools?"

---

## Rule 3

Business logic belongs in feature modules.

Avoid giant utility folders.

Preferred:

```
features/
  github/
  analysis/
  reviews/
  repositories/
```

Not:

```
utils/
  everything.ts
```

---

# 10. Code Quality Standards

All code should prioritize:

## Readability

A future developer should understand it.

---

## Maintainability

Avoid clever solutions.

Simple is better.

---

## Type Safety

Use TypeScript properly.

Avoid:

```ts
any
```

unless there is a strong reason.

---

## Component Size

Prefer small focused components.

Avoid:

1000-line components.

---

# 11. AI Development Rules

AI assistants are implementation partners.

They are not architects.

Before implementing a feature:

1. Understand the requirement.
2. Check existing architecture.
3. Write/update specification.
4. Implement.
5. Test.
6. Commit.

AI should never:

- Introduce random frameworks
- Rewrite large sections without approval
- Create unnecessary abstractions
- Change architecture without discussion

---

# 12. Feature Development Process

Every feature follows:

Idea
↓
Specification
↓
Design
↓
Implementation
↓
Testing
↓
Review
↓
Commit

---

# 13. Git Rules

Commit frequently.

Commits should describe intent.

Good:

- `feat: add GitHub authentication flow`
- `feat: create repository dashboard`
- `fix: resolve PR scoring calculation`

Bad:

- `changes`
- `stuff`
- `update`

---

# 14. Naming Conventions

## Components

PascalCase:

- `SurfaceScore.tsx`
- `RepositoryCard.tsx`

## Functions

camelCase:

- `calculateRiskScore()`
- `analyzePullRequest()`

## Database

snake_case:

- `pull_requests`
- `repository_analysis`

---

# 15. Surface Terminology

Use these terms consistently.

## Surface Score

The overall attention priority score.

Example:

8.7 / 10

## Attention Area

A section requiring human focus.

## Surface Report

The generated analysis output for a pull request.

## Review Compression

The process of reducing a large PR into meaningful review areas.

## Human Judgment Zone

The parts where engineers must decide.

---

# 16. AI Engine Philosophy

The AI engine should follow:

Repository Context
+
Changed Files
+
Diff Analysis
+
Static Signals
+
AI Reasoning
=
Surface Report

AI should not analyze blindly.

Context matters.

---

# 17. User Experience Standards

The user should always know:

- What is happening
- Why something is shown
- What action to take

Avoid:

- Confusing dashboards
- Empty information
- Overwhelming data

---

# 18. MVP Definition

Surface MVP is successful when:

A user can:

1. Visit Surface.
2. Authenticate with GitHub.
3. Install the Surface GitHub App.
4. Connect a repository.
5. Open a pull request.
6. Receive a Surface Report.
7. Understand what requires attention.

Nothing beyond this is required for MVP.

---

# 19. Decision Framework

When deciding whether to build something:

Ask:

## Question 1

Does this reduce review cognitive load?

If no, reconsider.

## Question 2

Does this increase reviewer confidence?

If no, reconsider.

## Question 3

Would a developer immediately understand the value?

If no, improve the concept.

---

# 20. Long-Term Vision

Surface aims to become the attention layer of software engineering.

The future is not:

AI writes all code.

The future is:

AI helps humans understand what matters.

Surface exists at that intersection.