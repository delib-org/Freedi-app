# Patterns to reuse

All in `apps/sign/src/components/researchMode/`. If the folder is missing, the branch
`feature/sign-research-mode` is not merged yet: `git show feature/sign-research-mode:<path>`.

| Need | File | Note |
|---|---|---|
| Look of buttons | `_keys.scss` | `--key`, `--key-strong`, `.segments`, high contrast |
| Icon button with popup | `IconButton.tsx`, `hint.ts`, `HintLayer.tsx` | one popup layer for the page |
| Menu that slides open under an item | `SentenceMenu.tsx`, `_reveal.scss` | grid rows 0fr to 1fr: any height, no max-height guess |
| Click/tap keeps it open | `useTapMenus.ts` | `data-sentence` on the item, `data-menu` on the menu |
| Press elsewhere closes | `useCloseOutside.ts` | listens while capturing, so the opening press does not close it |
| Panel that slides both ways | `Slide.tsx`, `_motion.scss` | keeps its content until closed; `SLIDE_MS` must equal `--slide-panel` |
| Original Sign hover menu | `../paragraph/ParagraphCard.module.scss` | the model Tal pointed to |
| Written rules | `docs/ia/sign-research-mode.md`, items 10-13 | |

## Traps met

- CSS Modules: every selector needs a local class. Later partials win at equal specificity.
- A whole paragraph can be `role="button"`: do not treat that as a control when ignoring clicks.
- `:has(:focus-visible)` and `[aria-expanded='true']` keep a menu open; closing needs the panel closed too.
- A custom property is not animated, but a property that uses it is.
- `color-mix` with a translucent token gives a translucent result; use `rgb(from ...)` inside `@supports`.
- A grid gap appears at once with a new child: animate a negative margin of that gap.
- Cut overflow only while moving, or shadows and focus rings are clipped.
- Vote colours under white text: mix with `--text-primary` until AA (4.5:1).
- Shared `Button variant="ghost"` has no fill and reads as text: give it `className={styles.key}`.
