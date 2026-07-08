## **Surface** 

by Benzoic AI 

## **Attention Intelligence Platform (AIP) for Engineering** 

Product Foundation Document 

## **What is Surface?** 

Surface compresses pull requests into the smallest set of changes that require human judgment. 

Everything else is implementation. 

Surface is an ʻAttention Intelligence Platform’ for Engineering and Development. 

## **CodeRabbit reviews code.  Copilot explains code.  Cursor writes code.** 

**Surface** decides what deserves **human attention** . 

## **The Problem** 

Software engineers are no longer bottlenecked by writing code. 

They are bottlenecked by reviewing (tons of) AI-generated code. 

**Every new AI model...** Makes code generation **cheaper** Makes code review **more expensive** 

_Surface exists to restore that balance._ **It does not review code. It reviews attention.** 

## **Philosophy** 

## **Surface is built on a single conviction:** 

Attention is the scarcest resource in modern engineering. 

Not talent. Not compute. Not headcount. Attention. 

Surface does not tell engineers what is wrong with their code. It tells them where to direct their judgment and where they can safely look away. 

Trust compounds slowly and disappears quickly. That is why Surface is conservative by default: when uncertain, it increases review — never decreases it. 

## **Vision** 

**Become the operating system for engineering attention.** 

Version 1 is Pull Requests. The long-term surface is every engineering signal that competes for human focus: 

- Pull requests (v1) 

- Incidents 

- CI failures 

- Dependency updates 

- Security alerts 

- Documentation changes 

Each of these surfaces represents a stream of engineering signals where human attention is finite, and prioritization is everything. 

## **Who Surface is For** 

## **Primary Customer** 

Software teams actively using AI coding assistants — teams that now generate far more code than humans can comfortably review. 

## **Examples of relevant AI coding tools:** 

- Cursor 

- Claude Code 

- GitHub Copilot 

- Windsurf 

- Gemini CLI 

These teams need a system that answers one question for every PR: 

Where should I direct my brainpower? 

## **Early Adopter Profile** 

Surface is not built for enterprise first. The teams who feel review fatigue earliest are: 

- Startups (2–50 engineers) moving fast with AI 

- Agencies shipping across multiple codebases 

- Open-source maintainers managing external contributions 

- Solo founders using AI to punch above their weight 

They are the canary. If I win them, the enterprise follows. 

## **What Surface Does** 

## **The Three-Type Framework** 

Every pull request contains three types of changes. Most review tools treat them identically. Surface does not. 

|**Type**|**Category**|**Review Directive**|
|---|---|---|
|**A**|Generated code, formatting,<br>snapshots, tests|Ignore — consumes near-zero attention|
|**B**|Business logic: authentication,<br>billing, permissions, database|**Review carefully — high-stakes logic**|
|**C**|Configuration, dependencies,<br>infrastructure|Skim with context — environment-aware|



## **The Surface Report — An Example** 

A PR arrives: 47 files changed, +3,942 / -1,184 lines. GitHub says: good luck. Surface says: 

**==> picture [471 x 245] intentionally omitted <==**

**----- Start of picture text -----**<br>
Surface Report<br>──────────────────────────────────────────<br>Surface Score       8.4<br>Estimated Review    6 minutes<br>Review First<br>✓  auth.ts              — Token expiration risk<br>✓  billing.ts           — Stripe webhook change<br>✓  paymentWebhook.ts    — External API surface<br>Skim<br>  API docs   Config   Tests<br>Ignore<br>  Formatting   Snapshots   Generated code<br>──────────────────────────────────────────<br>**----- End of picture text -----**<br>


That is the product. 

## **What Surface is Not** 

Surface answers exactly one question: Where should I look first? 

## **It is not:** 

- Another Copilot 

- Another Cursor 

- Another ChatGPT wrapper 

- A bug finder 

- A code generator 

- A security scanner 

- A static analyzer or lint tool 

Surface does not critique code. It prioritizes attention. That distinction is the entire product. 

## **Product Principles** 

Every feature must satisfy at least one of the following principles. 

## **1. Reduce cognitive load** 

Not clicks. Not tokens. Brainpower. Features that add friction without saving mental energy are cut. 

## **2. Never replace judgment — only direct it** 

Surface surfaces signal. Engineers make the call. The product never pretends to decide what is safe. 

## **3. Explain prioritization — never hide reasoning** 

If Surface says "review this," it explains why. Black-box prioritization destroys trust. 

## **4. Conservative by default** 

When uncertain, increase review — never decrease it. Trust compounds slowly and disappears quickly. 

## **Positioning — Surface vs. CodeRabbit** 

Surface occupies a fundamentally different category from existing AI review tools. 

|**CodeRabbit**|**Surface**|
|---|---|
|Question: "Is there something wrong?"<br>Answer: "Here are 14 suggestions."<br>Mode: Critique|Question: "Where should I spend the next 5<br>minutes?"<br>Answer: "These 61 lines determine whether this<br>PR is safe."<br>Mode: Prioritization|



One is critique. One is prioritization. That is a fundamentally different workflow — and a fundamentally different value proposition. 

## **Installation Experience** 

Surface should feel magical on first use. Zero configuration. No setup prompts. 

1. Install GitHub App 

- ↓ 

2. Choose repository 

- ↓ 

3. Open first PR 

- ↓ 

4. Surface comments automatically 

The first Surface comment a reviewer sees is the entire pitch. It must be immediately self-evident in its value. 

## **Core Product Objects** 

Everything in Surface revolves around five objects. 

|**Repository**|The unit of configuration. Where analysis happens.|
|---|---|
|**Pull Request**|The unit of work. The atomic event Surface processes.|
|**Surface Score**|A measure of how much human attention a PR requires. Not quality<br>— attention.|
|**Review Surface**|The specific files and functions requiring careful human review.|
|**Review Report**|The complete output Surface produces for a given PR.|



## **The Moat — Attention Graph** 

The sustainable advantage for Surface is not AI. Everyone has AI. 

The moat is the Attention Graph: a proprietary model of how much human attention any given code change deserves, built from signals including: 

- Authentication and permission logic 

- Public API surface changes 

- Schema migrations 

- Deleted logic and blast radius 

- Dependency chains 

- Generated vs. handwritten code detection 

- Duplicated change patterns 

This becomes the Attention Score — a number no one in the market currently produces, built on a question no one currently asks. 

## **Product Language** 

Surface owns its terminology. These are not generic terms — they are the product's identity. 

|**Surface Term**|**What It Replaces**|
|---|---|
|**Surface Report**|AI Review, PR Summary|
|**Surface Score**|Risk Score, PR Score|
|**Review Surface**|Areas of Concern, Flagged Files|
|**Attention Score**|Complexity Score, Review Weight|
|**Blast Radius**|Impact Assessment, Scope|
|**Critical Path**|High Priority, Must Review|
|**Review Time**|Estimated effort, PR complexity|
|**Signal Ratio**|SNR, Important vs. noise|



## **Success Metrics** 

Surface is not measured by AI accuracy. It is measured by the human time and attention it restores. 

|**Metric**|**Why It Matters**|
|---|---|
|**Average review time saved**|Validates the core value proposition|
|**Average files skipped per PR**|Measures noise reduction|
|**Reviewer confidence score**|Signals trust in Surface's prioritization|
|**High-risk change detection rate**|Validates the Attention Graph accuracy|



**Review completion time** Shows workflow acceleration **PR throughput per engineer** Measures team-level productivity lift 