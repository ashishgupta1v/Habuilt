# Habuilt Design System (`DESIGN.md`)

> Benchmark: **Linear Light × Stripe × Apple Wallet**  
> Mode: **Operate** (authenticated app & settings) · **Read** (`/help`, `/changelog`, legal)  
> Hallmark Stamp: `/* hallmark: operate | waiver: 63 category-dot */`

---

## 1. Visual Thesis & Surface Inversion

Habuilt feels like a quiet, precision personal instrument — never a loud gamified dashboard.
- **Working lists (`Today`, `Habits`)** use airy single-axis hairline dividers inside calm `--surface-1` containers.
- **Focal hero moments** use **at most 1 inverted Charcoal-Obsidian Wallet Hero Card** (`--surface-inverted`) per screen:
  - `Rewards`: Available balance pass
  - `Focus`: Active timer ring
  - `Review`: Weekly recap card

## 2. 3-Tier Dynamic Semantic Tokens (`resources/css/design-system/tokens.css`)

| Role | Light (Calm Ivory) | Dark (Charcoal-Moss) | High Contrast (AAA) | Rule |
|---|---|---|---|---|
| `--canvas` | `#F6F7F1` | `#0E120F` | `#FFFFFF` / `#080A08` | Page ground only |
| `--surface-1` | `#FCFDF9` | `#161B17` | `#FFFFFF` / `#101410` | Cards, grouped lists, modals |
| `--surface-2` | `#EFF1E9` | `#1E251F` | `#F0F2EC` / `#1A201A` | Inset inputs, subtle tracks, hover rows |
| `--surface-inverted` | `#111612` | `#1B231D` | `#000000` / `#161C17` | Max 1 Wallet Hero Card per page |
| `--ink-on-inverted` | `#F4F6EE` | `#F4F6EE` | `#FFFFFF` | Primary text inside inverted card |
| `--ink-muted-inverted` | `#AEB7AB` | `#B8C1B5` | `#E5EAE0` | Secondary text inside inverted card |
| `--ink-1` | `#111612` | `#F2F4EC` | `#000000` / `#FFFFFF` | Primary headings & row titles |
| `--ink-2` | `#465044` | `#BFC7BA` | `#111612` / `#E8ECE4` | Supporting labels & body (`>=7:1`) |
| `--ink-3` | `#636D60` | `#919A8D` | `#1A1F1A` / `#D1D8CE` | Hints, placeholders, disabled (`>=4.5:1`) |
| `--hairline` | `rgba(17,22,18,0.08)` | `rgba(242,244,236,0.10)` | `#1A1F1A` / `#E5EAE0` | Single-axis row dividers & 1px borders |
| `--hairline-strong` | `rgba(17,22,18,0.16)` | `rgba(242,244,236,0.20)` | `#000000` / `#FFFFFF` | Hover & focused borders |
| `--accent-lime` | `#D9F27A` | `#D9F27A` | `#C7EB4A` / `#E8FF8B` | Primary CTA fill & active toggle ONLY |
| `--accent-ink` | `#0C110D` | `#0C110D` | `#000000` | **Mandatory** text/icon color on `--accent-lime` |
| `--accent-olive` | `#3F5C1E` | `#9AC95B` | `#0F5123` / `#7EEFA6` | Inline positive links, progress strokes, checked state |
| `--danger` | `#B91C1C` | `#F87171` | `#991B1B` / `#FCA5A5` | Destructive actions & failed-sync alerts |

### Botanical / Mineral Category Tokens
Used strictly as `6px` indicator dots, soft icon wells, or subtle tint badges — never 4-sided neon borders on every list row:
- `fitness`: Sage `#2F6B4F` (Dark `#6EC39A`)
- `nutrition`: Warm Ochre `#8C5A1B` (Dark `#E2B571`)
- `work`: Slate Cobalt `#2E5280` (Dark `#8BB3E8`)
- `rest`: Muted Plum `#5F4A7D` (Dark `#C3B0DF`)
- `family`: Terracotta Rose `#8C4752` (Dark `#DF99A4`)
- `ops`: Steel Teal `#2F5E6B` (Dark `#83BAC9`)

## 3. Typography (Self-Hosted WOFF2 — Offline & APK Parity)
- **Display & UI:** `Geist` (`/fonts/geist-latin.woff2` + `geist-latin-ext.woff2`, weights `400..700`, `font-display: swap`).
- **Tabular Numerals, Times, Durations & Codes:** `JetBrains Mono` (`/fonts/jetbrains-mono-latin.woff2`, weights `400..600`, `font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1, 'zero' 1;`).
- **Scale:** Wallet Metric `clamp(2.25rem, 5vw, 3rem)` / `700` / `-0.04em` · `H1` `clamp(1.625rem, 3vw, 2rem)` / `700` / `-0.03em` · `H2` `17px` / `650` · Row `15px` / `550` · Meta `12–13px` / `500–600`.
- **Voice:** Sentence case everywhere, untracked labels (no uppercase eyebrows).

## 4. Nested Radius Ladder
- Hero / Modal: `24px`
- Card / Grouped section: `18px`
- Row / Input: `12px`
- Chip / Button: `10px` (or `9999px` full pill for toggles & status chips)

## 5. Motion Contract (`GSAP ^3.15.0` via `resources/js/lib/calmMotion.js`)
- `150–280ms`, `power3.out` (`transform` / `opacity` / SVG `stroke-dashoffset` only).
- Scope every tween inside `gsap.context()` and revert on `onUnmounted`.
- Mandatory `prefers-reduced-motion: reduce` fallback on every tween and CSS transition.
- **Zero** `transition: all`, zero animated `width` / `height` / `top` / `left`, zero infinite glows.

## 6. Hallmark v2.0 Floor Rules & Single Waiver
- Zero literal colors or `font-family` outside `tokens.css`; zero undefined CSS vars.
- `overflow-x: clip` on `html` & `body` (never `hidden`, never `100vw`).
- `minmax(0, 1fr)` grid tracks; `overflow-wrap: break-word; min-width: 0` on display heads.
- `>=44×44px` tap targets, instant `:focus-visible` ring, WCAG AA `>=4.5:1` / High Contrast AAA `>=7:1`.
- Zero tracked uppercase eyebrows, zero middle-dot meta chains, zero arrows glued to text, zero card-inside-card nesting.
- **Waiver (`63 category-dot`):** Minimal `6px` botanical category indicator dots on `Today` / `Habits` rows are permitted for scannability.

## 7. Product & Privacy Invariants
- Server owns check-in points (immutable ledger); never invent a second composite/health score.
- Partner sees only `Kept` / `Not yet`, private anchors, and optional zero-text weekly check-in.
- Zero `warrior`, `Sovereign`, `executive`, `XP`, or `Peridot` branding.
