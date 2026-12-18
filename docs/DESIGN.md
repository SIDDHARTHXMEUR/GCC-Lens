# GCC Lens Design System

GCC Lens uses a restrained, high-contrast editorial aesthetic built around **two surface materials**, a **single shared typography token scale**, and **predictable motion**.

## 1. Color & Surface System

| Token | Hex | Role |
| :--- | :--- | :--- |
| `--color-canvas` | `#F1EDE0` | Warm paper canvas background |
| `--color-paper` | `#F7F4EA` | Paper surface tiles (`tile-paper`, `border: 1px solid #CFCABA`, `radius: 16px`) |
| `--color-ink-surface` | `#0F2B21` | Ink surface tiles (`tile-ink` — code editor, graphs, active steppers) |
| `--color-lime` | `#CDF25A` | Single focal accent (`look here now` — active tabs, selected step, live highlights) |
| `--color-terracotta` | `#C9573B` | Compile errors, removed code indicators, status dots |
| `--color-text` | `#111A14` | Primary body & heading ink on Paper (`>13:1` contrast) |
| `--color-text-secondary` | `#55635A` | Secondary descriptions on Paper (`>5.5:1` contrast) |
| `--color-text-tech` | `#4A5A50` | Muted technical mono labels on Paper (`>6.5:1` contrast) |
| `--color-text-on-ink` | `#EFEBDD` | Cream ink on `#0F2B21` Ink surfaces (`>13:1` contrast) |

Soft sage (`#E7ECDD` / `#C5CCB6`) is reserved strictly for diff highlights and inline callouts (`.callout-sage`), never as an outer panel surface. All gradients, drop shadows, glow effects, and purple/blue accents are forbidden.

## 2. Typography ("Two Voices")

- **Editorial Serif (`Newsreader Variable`)**: Display titles, headings, stage names, and tabular/lining italic numerals (`font-variant-numeric: tabular-nums lining-nums`). Weights: `400`, `500`.
- **UI Sans (`Inter Tight Variable`)**: Body copy, buttons (`36px` height), and plain-English descriptions. Weights: `400`, `500`, `600`.
- **Technical Mono (`IBM Plex Mono`)**: Compiler flags (`-O3`), C/Assembly code, IR symbols, eyebrows, and technical tags with ligatures disabled (`font-variant-ligatures: none`). Weights: `400`, `500`.

### Token Scale (`web/src/styles/tokens.ts` + `web/tailwind.config.js`)

| Token | Size / Line-Height | Tracking / Usage |
| :--- | :--- | :--- |
| `display` | `64px / 68px` | `-0.02em` hero numerals & display headings |
| `h1` | `44px / 48px` | `-0.02em` Insight headline & card stat numerals |
| `h2` | `30px / 36px` | `-0.015em` Wordmark & major panel headings |
| `h3` | `22px / 28px` | `-0.01em` Stage cards & sub-panel titles |
| `body` | `16px / 26px` | Readable prose (`max-width: 68ch`, `text-wrap: pretty`) |
| `small` | `14px / 22px` | Explanations, buttons (`h-9`), helper text |
| `code` | `13.5px / 22px` | Monaco editor, GIMPLE, RTL, Assembly listings |
| `label` | `12px / 16px` | `+0.08em` uppercase eyebrow labels & mono badges |

Checked automatically via `node web/test/typographyTokens.test.mjs`.

## 3. Shared UI Primitives (`web/src/components/ui/index.jsx`)

- **`Tile`**: Strictly `'paper' | 'ink'`, `16px` radius, `1px` hairline border.
- **`Button`**: Single `36px` (`h-9`), `10px` radius system (`primary`, `secondary`, `link`).
- **`Segmented` & `Tabs`**: Shared `framer-motion` `layoutId` pill / underline transitions (`240ms cubic-bezier(0.2, 0.8, 0.2, 1)`).
- **`Eyebrow`, `Chip`, `Stat`, `CodePanel`, `Tooltip`**: Consistent spacing (`4 / 8 / 12 / 16 / 24 / 32 / 48`) across all views.

## 4. Motion System

- **Single Easing Curve**: `cubic-bezier(0.2, 0.8, 0.2, 1)`
- **Three Durations**: Fast `160ms` (stage crossfades), Medium `240ms` (pill & underline slides), Slow `360ms` (proportional bars & counters).
- **Reduced Motion**: `MotionConfig reducedMotion="user"` and CSS `@media (prefers-reduced-motion: reduce)` snap straight to end states.
