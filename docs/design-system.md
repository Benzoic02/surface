**SURFACE UI** by Benzoic AI 

Product Design Specification 

## **Design Philosophy** 

## **Surface should feel like an engineering instrument, not an AI chatbot.** 

It should communicate: 

- Precision 

- Trust 

- Focus 

- Calmness 

- Competence 

It should never feel playful, loud, or “AI gimmicky.” 

If GitHub is a workshop, and Linear is a notebook — 

Surface is a control room. 

## **Core Design Principles** 

Every design decision should support one of these five principles. 

## **1.  Information > Decoration** 

UI exists to communicate. Not impress. 

## **2.  One Primary Action** 

Every page has one obvious thing to do. No visual competition. 

## **3.  Attention Hierarchy** 

The most important information should be visible within 3 seconds. 

## **4.  Calm Interfaces** 

Lots of breathing room. Minimal borders. Minimal gradients. Minimal animations. Developers spend hours inside tools — Surface should reduce fatigue. 

## **5.  Consistency** 

Everything should feel mathematically aligned. Nothing random. 

## **Typography** 

## **Primary Font — Urbanist** 

Used for: headings, navigation, buttons, cards, labels. 

|**Weights**|400  ·  500  ·  600  ·  700|
|---|---|
|**Avoid**|800+|



## **Monospace — JetBrains Mono** 

Used for: code, PR metadata, file paths, scores, numbers, Git SHAs. Never use another monospace. 

## **Typography Scale** 

|**Hero**|48px|
|---|---|
|**H1**|36px|
|**H2**|28px|
|**H3**|22px|
|**Card Title**|18px|
|**Body**|16px|
|**Small**|14px|
|**Caption**|12px|
|||
|**Line Height**|1.5|
|**Letter Spacing**|Slightly negative on large headings|



**Color Palette** 

## **Background** 

|**Swatch**|**Token**|**Usage**|
|---|---|---|
|**#0A0A0A**|**Primary**|Base app background|
|**#111111**|**Secondary**|Inputs, code blocks|
|**#181818**|**Elevated Cards**|Cards, panels, modals|
|**#202020**|**Hover**|Hover state fill|
|**#2B2B2B**|**Borders**|All hairline borders|



## **Text** 

|**Swatch**|**Token**|**Usage**|
|---|---|---|
|**#FFFFFF**|**Primary Text**|Headings, key content|
|**#E4E4E4**|**Secondary Text**|Body copy|
|**#B8B8B8**|**Muted**|Captions, placeholders|
|**Accent Colors**|||
|**Swatch**|**Token**|**Usage**|
|**#42F5C8**|**Primary — Teal**|Hovers, glows, charts|
|**#D0FFF6**|**Light Teal**|Subtle highlights|
||||
|**Swatch**|**Token**|**Usage**|
|**#FF0066**|**Danger**|Critical risk, delete, errors — never bright red|
|**#F5B942**|**Warning**|Caution states|
|**#59A8FF**|**Info**|Informational states|



## **Surface Score Colors** 

**Swatch Token Usage** 

|**#42F5C8**|**10**|Bright Teal|
|---|---|---|
|**#D0FFF6**|**7–9**|Soft Teal|
|**#F5B942**|**4–6**|Yellow|
|**#7A7A7A**|**1–3**|Grey|
|**#FF0066**|**Critical**|Red|



## **Spacing System** 

Use an 8px grid. Everything should be divisible by 8. Never invent values. 

4   8   16   24   32   40   48   64   80   96 

## **Border Radius** 

|**Small**|8px|
|---|---|
|**Cards**|12px|
|**Dialogs**|16px|
|**Buttons**|10px|
|**Large Panels**|20px|



## **Cards** 

Cards are Surface's main component. Every major object is a card: Repository, PR, Surface Report, Risk, Analytics. 

|**Background**|#181818|
|---|---|
|**Border**|1px  #2B2B2B|
|**Padding**|24px|
|**Radius**|12px|
|**Shadow**|No heavy shadows|
|**Hover**|Slight border glow — not elevation|
|||
|**Buttons**||
|**Primary**|Filled teal (#42F5C8), black text, brighter on hover|
|**Secondary**|Transparent, border only|
|**Ghost**|No border, hover background only|
|**Danger**|Outline red — filled only for destructive actions|
|||
|**Height**|44px|
|**Icon Size**|18px|
|**Padding**|24px horizontal|
|**Shape**|Never rounded pills|



|**Inputs**|**Inputs**|
|---|---|
|**Background**|#111111|
|**Border**|#2B2B2B|
|**Focus**|#42F5C8 — very subtle glow|
|**Placeholder**|Muted grey|
|**Height**|44px|



## **Navigation** 

**Sidebar (collapsed)** 72px width **Sidebar (expanded)** 240px width **Top Navigation** 64px height **Collapsed State** Icons only **Menus** No nested menus 

## **Icons** 

Use Lucide only. Consistent. Minimal. Never mix icon libraries. 

**Stroke** 2px **Sizes** 18  ·  20  ·  24 **Style** Never use filled icons 

## **Shadows** 

Keep shadows almost invisible. 

|**Cards**|0 4px 16px rgba(0,0,0,0.15)|
|---|---|
|**Dialogs**|0 12px 48px rgba(0,0,0,0.30)|
|**Buttons**|None|



## **Dividers & Tables** 

Never use heavy separators. Instead: 1px, #2B2B2B. 

Tables are minimal. No zebra stripes. Only hover states. 

## **Animations** 

**Duration** 120–200ms **Easing** Never bounce, never overshoot **Use** Opacity, transform, blur, subtle scale **Avoid** Elastic, spin, long fades 

## **Charts & Code Blocks** 

## **Charts** 

Dark background. Minimal gridlines. Teal highlights. No rainbow palettes. 

## **Code Blocks** 

|**Font**|JetBrains Mono|
|---|---|
|**Background**|#111111|
|**Radius**|8px|
|**Padding**|16px|



## **Empty States, Notifications & Loading** 

## **Empty States** 

Minimal geometric illustration. Headline is actionable, e.g.: 

“No pull requests need your attention. You're all caught up.” 

## **Notifications** 

Top-right. Small. Auto-dismiss. Never modal unless destructive. 

## **Loading** 

Skeleton loaders. No spinning AI logos. 

## **Dark Mode** 

Dark is the primary experience. A light mode can be added later, but every component should be designed for dark mode first. 

## **UI Tone** 

Surface should feel: 

- ✓ **Quiet** ✗ **Futuristic** ✓ **Intentional** ✗ **Cyberpunk** ✓ **Minimal** ✗ **Neon overload** ✓ **Technical** ✗ **Playful** ✓ **Premium** ✗ **Cartoonish** ✓ **Confident** ✗ **“AI magic”** 

## **Brand Language** 

Avoid generic AI terminology. Use consistent product-specific language throughout the interface. 

||**Instead of**|**Use**|
|---|---|---|
||~~AI Summary~~|**Surface Report**|
||~~Risk Score~~|**Surface Score**|
||~~Important Files~~|**Review First**|
||~~Ignore~~|**Low Attention**|
||~~Review Queue~~|**Attention Queue**|
||~~AI Recommendation~~|**Review Guidance**|
||~~Impact~~|**Blast Radius**|
||~~Code Changes~~|**Review Surface**|



These terms reinforce your product's identity every time a user interacts with it. 

## **The “Surface Feeling”** 

If someone described Surface after using it for five minutes, this is the standard every screen should be judged against: 

“It feels like Linear and GitHub had a child, but instead of showing me everything, it quietly points me to what actually matters.” 
