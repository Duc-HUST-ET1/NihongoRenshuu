# UI/UX audit — Kotoba learning platform

**Scope:** Historical review of the original `frontend/web` interface. Findings below describe the pre-redesign UI; the current visual direction and verification status are recorded at the end.

## Product and implementation snapshot

- Standalone React 19, TypeScript 5.7, Vite 6 and React Router 7 app. Styling uses the existing global CSS plus `styles/dashboard.css` and `styles/redesign.css`; there is no Tailwind configuration or component library.
- `App.tsx` contains the application shell and all route screens. `data.ts` holds N5/N4 lessons and quiz questions. `localStorage` key `kotoba-prototype-v1` persists preferences, review IDs, learned IDs and quiz history.
- The current visual direction is Japanese editorial learning with pale lavender surfaces, indigo learning actions, coral details, Be Vietnam Pro and Noto Sans JP. Furigana settings and ruby-based learning content remain part of the experience.
- Skill search results: the broad education result recommends playful clay styling, while the LMS result recommends accessible flat design. The minimalism/Swiss result emphasizes whitespace, grid, typography and essential elements. The specific Japanese elegant font result recommends Noto Serif JP; that conflicts with the project requirement and is intentionally not adopted. The React stack retry returned relevant measured memoization, TypeScript props and lifted-state guidance; no blanket component memoization is proposed.

## Current interface and UX issues

### Visual hierarchy and consistency

- Global CSS is compressed into a very long stylesheet, with many raw hex values and small, component-specific values rather than a documented semantic token layer.
- Several UI text rules are 8–11px, including supporting copy, metadata and mobile labels. This is difficult to scan and falls below a comfortable reading size.
- Dashboard content is organized mostly as repeated white cards and small statistics. The primary learning action, daily goal, recommendations and history need clearer priority and more varied composition.
- Header breadcrumb text is static, so it does not orient the learner on deep routes. Several page-specific tasks use the same surface treatment despite different modes (lesson, review, quiz, mock test, progress).
- Japanese content is present, but reading, meaning and explanation hierarchy needs stronger typographic separation. Furigana preference and `<ruby>` behavior should be preserved while making the base Japanese text comfortable to read.
- The dashboard greeting includes an emoji. Keep icons in the existing Lucide family and reserve Japanese glyphs for actual learning content or intentional brand marks.

### Navigation, responsive behavior and interaction

- Desktop collapsible sidebar and mobile bottom navigation with a More menu are present, matching the established navigation decisions. Sidebar collapse is CSS-transitioned and the mobile menu state has no outside-click or Escape handling visible in source.
- Responsive breakpoints exist at 1100, 760 and 420px. Mobile library and lesson grids remain two-column at narrow widths, which may constrain Vietnamese labels and Japanese text. This needs viewport verification.
- Navigation and icon controls have inconsistent target sizes; several header and mobile controls appear smaller than recommended touch dimensions. Mobile fixed navigation reserves bottom padding in the page, but focused elements and open menus need inspection around the fixed bar.
- There is no visible route-level not-found screen or explicit route-change focus handling in the inspected router setup.

### Accessibility and forms

- Some controls have accessible names, but icon-only buttons use `title` or generic labels inconsistently. Sidebar collapse and the More menu lack explicit expanded state in the inspected markup.
- Focus styling is not explicit in the stylesheet excerpt; global form controls set `outline:none` without an evident `:focus-visible` replacement. This is a high-priority keyboard issue.
- Several labels wrap inputs implicitly rather than pairing explicit `for`/`id`; auth fields lack persistent labels when registration is off/on and validation feedback is not apparent.
- Color is sometimes the primary state cue (selected nav, selected filter/options). State should also have text, shape or semantic selection state.
- Reduced-motion handling is not present in the inspected stylesheet. Verify focus visibility, contrast, keyboard operation, labels, and reduced motion during implementation.

## Routes and functionality to preserve

Existing paths in `App.tsx`:

`/`, `/library`, `/learn/:id`, `/review`, `/review/session`, `/quiz`, `/mock`, `/progress`, `/settings`, `/auth`, `/welcome`, `/onboarding/level`, `/onboarding/goal`, `/onboarding/done`.

Preserve lesson filtering/search and skill query, lesson detail and ruby interaction, review toggling/session, quiz/custom quiz state and results, mock-test configuration/timer/results, progress/history, settings, auth demo state, onboarding flow, localStorage persistence and all mock data. Listening currently uses a mock player because no audio assets are included. N3–N1 are selectable but sample content is N5/N4. The README describes a prototype rather than a connected authentication/backend flow.

## Redesign targets

1. Establish semantic tokens and consistent type, space, control, surface and focus rules without adding a second theme architecture.
2. Refine the desktop shell and responsive mobile navigation, including route-aware page context and explicit control states.
3. Recompose the dashboard around the next useful learning action, goal progress and curated recommendations.
4. Make library discovery filters easier to scan and lesson cards more editorial than tabular.
5. Give Kanji/vocabulary, grammar, and listening distinct task-led compositions within one visual system.
6. Create focused review, flashcard, quiz and mock-test workspaces, and clearer progress/results/settings/onboarding layouts.
7. Retain all route paths, state transitions, data structures and localStorage behavior.

## Current redesign verification

- Production build and TypeScript check pass.
- All 14 existing routes were opened at desktop, tablet, and phone widths; an additional 320px pass found and fixed a document-width overflow.
- Dashboard, lesson detail, narrow-phone mock-test, and quiz-confirmation dialog were inspected in the browser. The suggested lesson and skill links still navigate to their existing routes; the quiz dialog opens and dismisses.
- Measured text pairs on the Dashboard meet WCAG AA contrast; primary action text measured 7.33:1 and lesson-meaning text on the feature surface measured 6.13:1.
- Full keyboard and assistive-technology testing on physical devices remains outstanding. The browser still reports pre-existing missing React `key` warnings in `MockPage` and `SettingsPage`; these are unrelated to the styling changes.
