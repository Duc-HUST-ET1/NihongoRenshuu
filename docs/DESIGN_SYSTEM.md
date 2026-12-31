# Kotoba design system

**Status:** Implemented across the React learning screens. This document records the shared visual direction and component rules.

## Direction

Use a **Japanese Editorial Learning Studio** direction: print-inspired type hierarchy and asymmetric grids, paired with a vivid indigo learning accent, warm coral details, and pale lavender paper surfaces. Use clearly grouped cards where they aid scanning, but vary their scale and role instead of repeating identical dashboard tiles. The active lesson should lead; goal, review, skills, assessment, and settings remain easy to find.

The UI Pro Max editorial-grid reference supports asymmetric composition and strong content hierarchy. Its educational-app claymorphism recommendation was rejected as too playful; the prior Swiss-minimal result was also too flat when applied literally. Apple’s principles of purpose, grouping, familiarity, and craft support a more expressive but still predictable interface. No decorative gradients, random Japanese motifs, or fabricated learning metrics.

## Semantic color tokens

Retain the established brand values and add role-based aliases. Any refinements must be contrast-checked against actual rendered states before adoption.

| Role | Proposed token | Value | Use |
|---|---|---:|---|
| Canvas | `--color-canvas` | `#F6F4FB` | App background |
| Surface | `--color-surface` | `#FFFFFF` | Primary content surfaces |
| Surface muted | `--color-surface-muted` | `#F0EDF8` | Quiet grouped areas |
| Text | `--color-text` | `#262238` | Primary text |
| Text muted | `--color-text-muted` | `#625E70` | Supporting text |
| Text subtle | `--color-text-subtle` | `#716C7E` | Metadata |
| Border | `--color-border` | `#E6E1EF` | Dividers and control edges |
| Action | `--color-primary` | `#5A3BC5` | Main actions, active navigation, learning focus |
| Action hover | `--color-primary-hover` | `#472BA8` | Hover state |
| On action | `--color-on-primary` | `#FFFFFF` | Text on primary |
| Accent | `--color-accent` | `#E97855` | Coral markers and secondary emphasis |
| Accent ink | `--color-accent-ink` | `#A44932` | Coral text on light surfaces |
| Success | `--color-success` | `#276C52` | Success with icon/text |
| Danger | `--color-danger` | `#A63F48` | Errors and destructive actions |
| Focus | `--color-focus` | `#5431BC` | Visible keyboard ring |

Use semantic roles in component rules, not scattered hex values. The large lesson surface uses solid indigo, not a gradient. Never use color alone for correctness, progress or selection.

## Typography

- Interface: `Be Vietnam Pro`, fallback `Noto Sans JP`, sans-serif.
- Japanese learning text: `Noto Sans JP`, sans-serif. Keep ruby/furigana controlled by the existing preference/interaction behavior.
- Scale: 12px metadata (only nonessential), 14px labels, 16px body/control, 18px lead, 24px section title, 32px page title, 40px display where composition permits.
- Body line height: 1.55–1.7; Japanese examples 1.8. Use 600–700 for headings and 400–500 for reading text.
- Japanese glyphs should be visually prominent without crowding readings or Vietnamese explanation. Avoid truncating lesson meanings; allow wrapping.

## Layout, spacing and breakpoints

- Spacing base: 4px; primary rhythm: 8, 12, 16, 24, 32, 48, 64px.
- Main content max width: 1440px; use fluid gutters (32–46px desktop, 20–27px tablet, 15–18px mobile).
- Breakpoints: 420px (small phone), 760px (mobile/tablet transition), 1024px (tablet/desktop), 1440px (wide desktop). Preserve existing navigation behavior: collapsible desktop sidebar; bottom nav plus More on mobile.
- Use flexible minmax grids and avoid horizontal overflow. The desktop learning surface pairs a featured lesson with a compact progress rail; skills reflow into a card grid. Fixed mobile navigation must leave content and keyboard focus unobscured.

## Surfaces and elevation

- Radius: 10–12px controls, 14–18px grouped cards, 20–22px feature surfaces; reserve pill radius for tags/status.
- Use white surfaces, fine borders, and one restrained shadow tier to clarify grouping. Give lesson, progress, skill, form, and exam surfaces distinct roles rather than applying one generic card everywhere.
- Use translucency only for floating navigation and overlays. Keep content panels opaque for contrast and reading comfort.

## Component rules

- **Buttons:** primary (one per view), secondary/outline, quiet text, danger. Minimum 44px height for primary touch controls. Include hover, pressed, disabled and loading states; use `:focus-visible` ring.
- **Inputs:** explicit visible labels, 44px minimum control height, clear focus ring, helper/error text tied with IDs and `aria-describedby`.
- **Cards/surfaces:** feature, lesson, stat, skill and grouped-setting surfaces have distinct roles and hierarchy; do not reuse one identical tile for every content type.
- **Navigation:** route-aware active state with icon and text, semantic links, accessible collapse/menu names and expanded state. Active state uses both shape/background and label/icon color.
- **Learning states:** progress and completion show label/icon plus color. Furigana remains preference/interaction controlled and uses `<ruby>`/`<rt>`.
- **Assessment workspaces:** isolate test content from dashboard chrome with readable question widths, explicit timer/section context and submission confirmation.

## Interaction and accessibility

- Keep keyboard focus visible and unobscured; support Escape for dismissible menus and dialogs.
- Respect `prefers-reduced-motion`; restrict transitions to short opacity/color/transform feedback and avoid layout movement.
- Ensure text contrast at least 4.5:1 for normal text and non-text control boundaries at least 3:1. Validate actual pairs when tokens are implemented.
- All icon-only controls need contextual accessible names. Decorative icons beside visible text are hidden from assistive technology.
- Preserve semantic headings, form labels, announced errors/results and keyboard-operable learning actions.

## Implementation

The controls come from [shadcn/ui](https://ui.shadcn.com) (Base UI and Tailwind CSS). Their code lives in `frontend/web/src/components/ui` and is ours to change. `frontend/web/src/styles/app.css` gives them the colours above through shadcn's token names, such as `--primary`, `--secondary` and `--border`, and sets the one focus ring used everywhere.

- Use a component from `components/ui` before writing a new control. `ButtonLink` is a link that looks like a `Button`; `ModalDialog` is the confirmation dialog.
- Default buttons, inputs and selects are 44px high. `sm` sizes are for dense, non-primary controls.
- Pages use Tailwind classes and the shared parts in `components/page.tsx` (`Heading`, `SectionHeading`, `BackLink`, `EmptyState`). `app.css` is the only stylesheet; keep it to colours, base rules and focus.
- Use the colour names (`bg-card`, `text-muted-foreground`), not hex values. They change with the theme. `bg-feature` is for large coloured panels with white text.
- The dark theme sets its own values under `.dark` in `app.css`. Its purple is lighter, so check a new pair of text and background in both themes: at least 4.5:1.
- A chart shows one measure in the primary colour and has its numbers as text or a table for screen readers.
- `data-part` attributes name an element for the browser tests. They carry no style.
