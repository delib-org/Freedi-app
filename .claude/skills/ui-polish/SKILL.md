---
name: ui-polish
description: How to design, redesign and polish screens in the Freedi/WizCol apps the way Tal likes them - clear sentence/menu separation, one look for buttons, icons with popups instead of text, menus on hover or tap, calm motion, responsive and RTL - and how to check it in a real browser before reporting. Use when building or changing any visible screen, and whenever Tal says a screen is unclear, ugly, old-fashioned, jumpy, not responsive, has too much text, or that people cannot tell what is a button ("looks like hell", "לא ברור מה כפתור", "קופצני", "עיצוב מודרני"), or asks for buttons, hover, animation, hierarchy or Gestalt work.
---

# UI polish

Learned over many rounds with Tal on Sign's Research Mode (December 2026). Each rule below
was paid for with a rejected version. Apply them **before** showing the first version.
The other rules still hold: `CLAUDE.md` (tokens, CSS modules, i18n, AA, tests) and
`clean-code` for the code.

## 1. Before designing

1. **Look at how the app already does it.** When Tal says "like before" or "this was clear",
   read that component and its SCSS from before the change (`git log`, `git show <commit>:<file>`)
   and copy its behaviour. Do not approximate from memory.
2. **Reuse** the patterns in `references/patterns.md` before inventing one.
3. A new screen or flow still needs the IA spec first; each rule Tal adds later goes into
   that spec too, so it survives the session.
4. **Scope.** Shared components serve other screens. Change the look inside the feature; a
   change outside it is something to ask about.

## 2. What the screen must do

**Hierarchy: the content first.**
- At rest, show the content only (the sentences). One next thing to do, at most. The rest on request.
- Content and the controls that work on it are visibly two things: content is large, with a
  line at its side; controls sit under it, smaller. Never put both in one white card.
- No background behind the content on hover. Darken its side line instead.
- Group by closeness, alignment and similarity (Gestalt), not by boxes and borders.

**Words: few.**
- Icons instead of sentences; but an icon alone is not clear, so every icon has a popup on
  hover, keyboard focus and long press, plus a name for screen readers.
- Keep a word beside the one main action. If menus are hidden, one line says how to reach them.

**Buttons: one look, and only for what can be pressed.**

| Kind | Look |
|---|---|
| Main action | Solid dark pill, one per place |
| Button | Flat pill in a light blue token, dark icon, 44px, no border, no shadow |
| Choices of one question (for/against, filters) | Share one pill |
| Chosen | Solid: green/red for a vote, dark for a filter |
| Open | Stronger blue |
| Link leading out | Underlined, no fill |
| Information (meters, counts, badges, names) | No fill, no edge, no round shape; help cursor if it explains |

Audit both ways: what looks pressable and is not (avatars, round + / − signs, tiles), and what is
pressable and does not look it (bare icons, "Cancel" as text, native selects, folding headings).
Never grey tiles, raised edges, thin frames or bottom lips: Tal called it "500 years old".
High contrast gets an outline in place of the tint.

**Menus on demand.**
- Desktop: hover, after ~0.12s. Touch: tap; a second tap closes. A click keeps it open. One at a time.
- A press anywhere else closes the menu **and** what it opened; never while a form is open in it.
- Always reachable by keyboard; hide from the eye only. Stays while something it opened is open.
- Say it once if hiding menus also hides information people relied on (counts, votes).

**Motion: calm.**
- Nothing appears or vanishes at once, closing included. Menu 0.32s, panel 0.42s, ease in and out.
- Opening and closing take equally long and wait equally long, so moving between two items
  leaves the page height unchanged.
- No control changes width when it opens. Colours fade (a gradient cannot; use a solid colour).
- Scroll smoothly, after the panel has its height. Respect reduced motion everywhere.

**Always.** Own width, not the window's (container queries), 320 to 1920; RTL with logical
properties; people anonymous unless the document says otherwise; all 7 languages.

## 3. Check in a browser before reporting

Passing tests said nothing about any of the rejections. After each visual change:

1. Screenshot desktop (1100) **and** phone (390, `isMobile`, `hasTouch`), at rest, menu open,
   panel open, form open. **Read the pictures** and look for the faults above.
2. High-contrast dark (`document.body.classList.add('a11y-contrast-dark')`).
3. Sideways overflow: `document.documentElement.scrollWidth - innerWidth` must be <= 0.
4. Motion: `scripts/measure-motion.js` (Playwright `browser_run_code_unsafe`).
5. Press outside, another item, a control elsewhere; keyboard to a hidden menu.
6. `tsc`, lint, tests of the app. With a feature flag: nothing differs with the flag off.

Clicks in these checks write to the emulator: use a test account, never press votes, and never
run them against production. A result right after a save may be a hot reload; run it twice.

## 4. Working with Tal

- Short rounds: change, check, commit locally, report, wait. One request at a time; no extra redesign.
- Plain short words, in the language Tal wrote in. First what changed on screen, then the link,
  then what was checked, **and what was not**. Say "not pushed or deployed".
- Where the request has two readings, take the likelier, say which, offer the other in one line.
- A bare "y" with several open questions: ask which. It is never a yes to push or deploy.
- Say what you deliberately left unchanged and why.
- Put each new taste rule in this file (rule, and the rejection behind it), not only in the code.
