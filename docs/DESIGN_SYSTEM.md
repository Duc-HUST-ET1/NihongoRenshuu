# Kotoba design system — proposal

**Status:** Implemented in `frontend/web/src/styles/global.css` as the shared visual layer. This document records the selected direction and component rules.

## Direction

Use a **Japanese Modern Editorial** direction: calm ivory canvas, ink-like navy typography, indigo for learning actions, restrained terracotta for emphasis, generous whitespace, clear grid alignment, and small Japanese details drawn from learning content. Keep the current Japanese Modern Hybrid brand. Favor crisp flat surfaces and selective elevation over claymorphism, glass, decorative gradients or repeated dashboard tiles.

The catalog’s educational-app result points to playful claymorphism, but its LMS result points to accessible flat design. The product brief asks for premium, focused adult learning and explicitly avoids playful excess, so the latter with editorial typography is the better fit. Minimalism & Swiss Style guidance supports whitespace, functional grids, clear type hierarchy and restraint. Preserve Be Vietnam Pro and Noto Sans JP; do not use the catalog’s Noto Serif JP suggestion because the project explicitly prohibits it.

## Semantic color tokens

Retain the established brand values and add role-based aliases. Any refinements must be contrast-checked against actual rendered states before adoption.

| Role | Proposed token | Value | Use |
|---|---|---:|---|
| Canvas | `--color-canvas` | `#F8F6F1` | App background |
| Surface | `--color-surface` | `#FFFFFF` | Primary content surfaces |
| Surface muted | `--color-surface-muted` | `#F1EEE8` | Quiet grouped areas |
| Text | `--color-text` | `#252B3A` | Primary text |
| Text muted | `--color-text-muted` | `#626775` | Supporting text; chosen for readable contrast |
| Text subtle | `--color-text-subtle` | `#747782` | Metadata after contrast check |
| Border | `--color-border` | `#E8E3D9` | Dividers and control edges |
| Action | `--color-primary` | `#5265A8` | Main actions and selected navigation |
| Action hover | `--color-primary-hover` | `#414F8A` | Hover state |
| On action | `--color-on-primary` | `#FFFFFF` | Text on primary |
| Accent | `--color-accent` | `#C66B55` | Secondary emphasis and exam timer |
| Success | `--color-success` | `#356B4A` | Success with icon/text |
| Danger | `--color-danger` | `#A63F3F` | Errors and destructive actions |
| Focus | `--color-focus` | `#344D9A` | Visible keyboard ring |

Use semantic roles in component rules, not scattered hex values. Never use color alone for correctness, progress or selection.

## Typography

- Interface: `Be Vietnam Pro`, fallback `Noto Sans JP`, sans-serif.
- Japanese learning text: `Noto Sans JP`, sans-serif. Keep ruby/furigana controlled by the existing preference/interaction behavior.
- Scale: 12px metadata (only nonessential), 14px labels, 16px body/control, 18px lead, 24px section title, 32px page title, 40px display where composition permits.
- Body line height: 1.55–1.7; Japanese examples 1.8. Use 600–700 for headings and 400–500 for reading text.
- Japanese glyphs should be visually prominent without crowding readings or Vietnamese explanation. Avoid truncating lesson meanings; allow wrapping.

## Layout, spacing and breakpoints

- Spacing base: 4px; primary rhythm: 8, 12, 16, 24, 32, 48, 64px.
- Main content max width: 1200px; use fluid gutters (24px desktop, 20px tablet, 16px mobile).
- Breakpoints: 420px (small phone), 760px (mobile/tablet transition), 1024px (tablet/desktop), 1440px (wide desktop). Preserve existing navigation behavior: collapsible desktop sidebar; bottom nav plus More on mobile.
- Use flexible minmax grids and avoid horizontal overflow. Fixed mobile navigation must leave content and keyboard focus unobscured.

## Surfaces and elevation

- Radius: 8px controls, 12px content panels, 16px feature surfaces; reserve pill radius for tags/status.
- Use borders as the default separation method. One restrained shadow tier for floating menus and prominent feature surfaces; no shadow on every card.
- No decorative glass blur. Use a soft tinted panel only when it improves grouping or highlights the active learning task.

## Component rules

- **Buttons:** primary (one per view), secondary/outline, quiet text, danger. Minimum 44px height for primary touch controls. Include hover, pressed, disabled and loading states; use `:focus-visible` ring.
- **Inputs:** explicit visible labels, 44px minimum control height, clear focus ring, helper/error text tied with IDs and `aria-describedby`.
- **Cards/surfaces:** feature, lesson, stat and grouped-setting surfaces have distinct roles and hierarchy; do not reuse one identical tile for every content type.
- **Navigation:** route-aware active state with icon and text, semantic links, accessible collapse/menu names and expanded state. Active state uses both shape/background and label/icon color.
- **Learning states:** progress and completion show label/icon plus color. Furigana remains preference/interaction controlled and uses `<ruby>`/`<rt>`.
- **Assessment workspaces:** isolate test content from dashboard chrome with readable question widths, explicit timer/section context and submission confirmation.

## Interaction and accessibility

- Keep keyboard focus visible and unobscured; support Escape for dismissible menus and dialogs.
- Respect `prefers-reduced-motion`; restrict transitions to short opacity/color/transform feedback and avoid layout movement.
- Ensure text contrast at least 4.5:1 for normal text and non-text control boundaries at least 3:1. Validate actual pairs when tokens are implemented.
- All icon-only controls need contextual accessible names. Decorative icons beside visible text are hidden from assistive technology.
- Preserve semantic headings, form labels, announced errors/results and keyboard-operable learning actions.

## Implementation boundary

Update the existing `frontend/web/src/styles/global.css` token layer rather than introducing Tailwind, a component library or another global theme. Keep React Router paths, mock data, local state and `kotoba-prototype-v1` storage semantics intact. The React catalog search recommends measured `React.memo` use, typed props and lifting shared state only when needed; avoid broad state/performance refactors as part of the visual redesign.
