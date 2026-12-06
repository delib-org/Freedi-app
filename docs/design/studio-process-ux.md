# Studio: Process (תהליך) — UX design, phase 1

Status: proposed, 2026-12-06. Not implemented.
Designs against: [docs/ia/studio-process.md](../ia/studio-process.md) (agreed 2026-12-06). Objects, labels, routes, flows and the one job of each screen come from there and are not repeated. Where this design needs something the spec does not give, section 9 says so; nothing in the IA is changed here.
Look: Studio's own system (`apps/studio/src/styles`, `_tokens.scss`, `@freedi/shared-styles`), [design-guide.md](../guides/design-guide.md), and Tal's `ui-polish` rules: content first, few words, one look for buttons, icons with a popup, menus on demand, calm motion.
Scope: the seven P1 screens and steps. The activity panel, run view and results are the existing ones; only their way back changes (to the stage). P2 and P3: section 8.

**How to read the wireframes.** They are right-to-left: each line is typed in reading order and drawn from the right (`<pre dir="rtl">`). `{…}` is an icon whose popup says what is in the braces. `[…]` is a button. `(… | …)` are choices sharing one pill. `‹…›` is text or a number Tal will supply. Stage names, goals, purposes, audiences, tools, sources and processing notes are from spec §2.2. The process names ("מתווה הקליטה", "אמנות כורזים"), every number and every date are stand-ins. Hazorea is drawn as it stood while stage 4 was open, to show "now" and "next"; Korazim as entered afterwards. State glyphs: ✓ סגור, ● פתוח, ○ מתוכנן, ⤼ דילגנו. Tool icons are written `{Join}`; the popup reads the full label ("מפגש חי · Join").

---

## 1. The decisions the spec left to UX (§10)

| # | Question | Decision |
|---|---|---|
| 1 | How the stages are shown | One vertical path: an ordered list on a rail at the inline start, the same on phone and wide. The node's shape is the stage state. The open stage carries the word "עכשיו", the first planned one "הבא". Sources: the rail into a stage is solid when it is based on the stage before it, dashed when not; a source that skips shows as a small `[↑3]`. No arcs are ever drawn (section 2.2) |
| 2 | Full screen or beside | Under 60rem of content width (every phone, most tablets): full screen, with ‹ › to the neighbouring stages. From 60rem: the stage opens beside the path (path 20rem at the inline start, stage at the end). Same URL in both |
| 3 | The goal in the head | Phone: the head is two lines, 56px, sticky: back + name + status, then the goal on one line with "…"; a tap unfolds it. On the process screen itself the goal is unfolded. Actions fold into `[⋯]` (section 2.1) |
| 4 | Purpose and tool on a row | Words: number, name, and one quiet line "purpose · audience · dates". Icons with a popup: state (the node), tool (with a visible ×n above one activity), a skipping source, a mismatch. Purpose stays a word: six abstract kinds have no safe icon |
| 5 | Primary action per stage state | מתוכנן with no activity: add it. מתוכנן with one, or outside the apps: "פתיחת השלב". פתוח: "סגירת השלב". סגור: write "מה למדנו" if empty, else none. דילגנו: none. Secondary: the state word is a button that opens the four states; `{עריכת שלב}`; `[⋯]` (section 5) |
| 6 | Add-stage step | One screen. A link box on top, the form under it. A recognised link ticks its tool and fills an empty name and dates; the manager ticks the tools of the stage, any number (section 4.4; Tal 2026-12-06: a stage may use several tools) |
| 7 | Key numbers, 1 or 20 | Stage totals: up to four stats in one row. One activity: the stats are that activity's, its row repeats nothing. Many: one number per row in an aligned column; filter and search above eight. Typed: `✎` and a dotted underline. Live: the tool's icon, no underline (section 2.3) |
| 8 | Mismatch lines | One quiet sentence at the top of the activities block: info glyph, body ink, no wash, no warning colour, one flat button. On the path, only `{ⓘ}` on the row (section 2.3) |
| 9 | Confirmations | "סיום התהליך": the step is the confirmation; reversible ("פתיחה מחדש"); no danger colour. "דילגנו": at once, with Undo in the toast. "הסרת שלב": a confirm dialog only when the stage holds something; an empty stage goes at once with Undo |
| 10 | Read months later | An ended process reads as a report: outcome and closing note at the top and at the end of the path; every closed row shows one line of "מה למדנו". A skipped stage stays in place, its node beside the rail, with the word "דילגנו" and its reason. Meta ink, never opacity |

---

## 2. Shared pieces

Look, from `ui-polish`: **main action** = solid pill with a word, one per place (`Button variant="primary"`, `--btn-primary` / `--btn-primary-text`). **Button** = flat pill, `--wash-primary` fill, `--text-title` ink, 44px, no border, no shadow. **Choices of one question** share one pill; the chosen one is solid (`--text-title` fill, `--card-default` text). **Link** = underlined, `--text-link`. **Information** (state, counts, tool, numbers) = no fill, no edge; a help cursor where a popup explains. Popups use the shared `.tooltip` atom: hover after 0.12s, keyboard focus, long press. Menus open on tap, one at a time, and close on a press elsewhere. Motion: opacity and transform only, equal in and out, nothing changes width; none under reduced motion.

### 2.1 The process head (on every screen at depth 1–3)

<pre dir="rtl">
── phone, inside a stage (56px, sticky under the top bar) ──
‹ אמנות כורזים                                ✓ המטרה הושגה
אמנות מוסכמות בנושאים שהתושבים ביקשו לשפר, חתו…        {⌄}
── phone, on the process screen (goal unfolded, up to 3 lines) ──
‹ מתווה הקליטה                              ● פעיל   [⋯]
יצירת מתווה קליטה מוסכם, והעברתו בקלפי
── wide (72px, sticky; the trail sits above it) ──
מתווה הקליטה                                                    ● פעיל   [⋯]
יצירת מתווה קליטה מוסכם, והעברתו בקלפי
</pre>

- **Name** is the way back: on a stage it links to the process; on the process, the `‹` beside it goes to תהליכים. On a phone the trail drops the process crumb, because the head is that crumb; from 600px the full trail shows above the head.
- **Goal** is content: body size, `--text-body`, a side line in `--border-light`. Clamped to one line inside a stage; the line is a button (`aria-expanded`) that unfolds it over the page, without pushing the page down.
- **Status** is information: glyph and word, never a button. ○ בתכנון · ● פעיל · ✓ המטרה הושגה · ✕ המטרה לא הושגה. "Not reached" uses the neutral closed tokens, not red: it is a fact, not an error.
- **`[⋯]`** (managers, process screen only): עריכה (name and goal become fields in place, saved on leaving the field), שתף/י, שליחת עדכון, תכנון עם AI, סיום התהליך or פתיחה מחדש, העברת התהליך לארכיון.
- Phone budget at 375×667: top bar 56 + head 56 + bottom tabs 56 leave 499px for the screen's own content. The head never changes height while scrolling.
- Legacy process with no goal: the goal line is the prompt "מה מטרת התהליך?" as a field (managers) with `[הוספת מטרה]`; viewers see no goal line.

### 2.2 The path

Row anatomy, in reading order: node · number · name · ("עכשיו" / "הבא") · `[↑n]` · `{ⓘ}` · tool icon ×n · `›`. Second line: purpose · audience · dates (audience shortens first, with the full text in its popup). Third line, closed stages only: one line of "מה למדנו". On wide the three lines become columns of one row and a headline number joins at the end.

- **A path, not a table.** The rail is a 2px line through the nodes (`--border-light`; `--text-title` up to the last closed stage, so progress reads as a darker stretch). Rows have no cards and no borders; a hover darkens the rail beside the row, never the row's background. The whole row opens the stage; the name is the link.
- **Now and next.** Open stage: filled node, name in bold, the word "עכשיו", `aria-current="step"`. Several open stages all say "עכשיו". Next: the first planned stage after the last open or closed one, with the word "הבא". Other states carry no word on the row; the node's popup names the state. On arrival the screen scrolls the first "עכשיו" row into view.
- **Sources without a tangle.** Three quiet means, no lines between distant rows: (1) the rail segment into a stage is solid when the stage names the one before it as a source, dashed when it does not; (2) a source further back shows as `[↑3]` beside the name (Hazorea 5: solid rail from 4, plus `[↑3]`; Korazim 3: solid from 2, plus `[↑1]`); its popup lists every source by number and name, each a link, and the processing note; (3) hover or focus on a row puts a ring on the nodes of its sources and of the stages it was used in. In both reference processes every stage builds on the one before, so the rail is solid throughout and the two marks are the only extra ink.
- **One activity or twelve.** The row does not grow. One activity: the tool icon alone. More: the icon and "×12". Activities are never listed on the path.
- **Outside the apps.** The same row and the same node. Only the tool slot differs (`{מחוץ לאפליקציות}`), there is no ×n, and its numbers carry the typed mark.
- **Skipped.** The node sits beside the rail, which passes it by; the row shows the word "דילגנו" and the reason on the second line.
- **Ends of the path.** After the last stage: `[+ הוספת שלב]` on a dashed node, with `[{תכנון עם AI}]` beside it. Then the goal node `⚑`: the path ends at the goal. While the process runs it holds `[סיום התהליך]`; after the end it shows the outcome and the closing note.
- **Order.** Each row's `[⋯]` (on hover or focus on wide, always visible on touch): עריכת שלב, הזז למעלה, הזז למטה, דילוג על השלב, הסרת שלב.

### 2.3 Numbers and mismatch lines

- **Typed or live.** Every key number shows where it comes from. Live: the tool's icon after the caption; popup "מתעדכן מ-Sign" and when it was last read. Typed: `✎` after the caption and a dotted underline under the value (the underline is the "you can edit this" sign and shows for managers only; the `✎` stays for everyone); popup "הוקלד ביד". The difference is a glyph and a line, not a colour. While live numbers load the value is "–" in a slot of the same size (`aria-busy`), so nothing jumps.
- **One activity or twenty.** Section 4.5.
- **Mismatch.** At the top of the activities block, at most one line per kind:

<pre dir="rtl">
{ⓘ} השלב סגור ופעילות עדיין פתוחה                 [שולחן 3 · חינוך ›]
{ⓘ} השלב פתוח וכל הפעילויות בו סגורות                  [סגירת השלב]
{ⓘ} השלב מתוכנן ופעילות כבר פתוחה                      [פתיחת השלב]
</pre>

  The first button opens that activity's panel (several open: the list filtered to "פתוח"). The other two set the stage state. Studio changes nothing by itself and nothing is blocked. Ink `--text-body`, glyph `--text-meta`, no background, `role="status"`.

---

## 3. תהליכים — `/orgs/:orgId`

Job: choose a process, or start one. The two reference processes are drawn in one list for the wireframe; each community's workspace lists its own.

<pre dir="rtl">
────────────── 375 ──────────────
תהליכים                 [{להתחיל עם AI}]  [+ תהליך חדש]

מתווה הקליטה                                 ● פעיל
יצירת מתווה קליטה מוסכם, והעברתו בקלפי
✓ ✓ ✓ ● ○ ○   שלב 4 מתוך 6 · שולחנות עגולים           ›

[▸ תהליכים שהסתיימו (1)]
אמנות כורזים                          ✓ המטרה הושגה
אמנות מוסכמות בנושאים שהתושבים ביקשו לשפר, חתומות…
✓ ✓ ✓ ✓      4 שלבים                                ›
</pre>

<pre dir="rtl">
────────────────────────── wide ──────────────────────────
הזורע › תהליכים
תהליכים          [חיפוש]            [להתחיל עם AI]  [+ תהליך חדש]

מתווה הקליטה            ● פעיל    │  ‹תהליך נוסף›          ○ בתכנון
יצירת מתווה קליטה מוסכם,           │  ‹מטרה›
והעברתו בקלפי                     │
✓ ✓ ✓ ● ○ ○  שלב 4 מתוך 6 ·       │  ○ ○ ○   3 שלבים
שולחנות עגולים               ›    │                           ›

[▸ תהליכים שהסתיימו (1)]
</pre>

- Words on a card: name, goal (two lines at most), status, "שלב 4 מתוך 6" and the open stage's name. The row of nodes is decoration for the same sentence (`aria-hidden`). No funnel, no member count, no tool chips: they belong to stages now.
- Primary: `[+ תהליך חדש]`. Secondary: "להתחיל עם AI" (a flat button with its word on wide, an icon with a popup on a phone). The search field appears above eight processes. Ended processes fold under one button, closed by default.
- Phone: one column, the cards separated by space and a hairline, no boxes. Wide: the existing two- or three-column grid.
- States. Empty, manager: the existing first-run card, with "תהליך חדש" as its main button and "להתחיל עם AI" as the second. Empty, viewer: one line, processes will appear here. Loading: three card placeholders of the same height. Error: "Could not load the processes." with `[נסה שוב]`; the title and the buttons stay. Not a member: the organization picker (as today).

## 4. Steps and screens inside a process

### 4.1 New process (step on תהליכים)

<pre dir="rtl">
────────────── 375: full-height sheet ──────────────
תהליך חדש                                       [✕]
שם התהליך
[ אמנות כורזים                                    ]
מה מטרת התהליך?
[ אמנות מוסכמות בנושאים שהתושבים ביקשו לשפר,
  חתומות בידי היישוב                              ]
[☐] התהליך הזה כבר קרה
                                  [בטל]   [צור]
────────────── wide: the same, a 30rem dialog in the centre ──────────────
</pre>

Two fields and one tick, nothing else; all words, no icons. The three small steps (4.1, 4.3, 4.6) hold the same content at both widths, so each is drawn once. Focus opens on the name. `[צור]` is off until both fields have text. Error: the fields keep their text and one line with `[נסה שוב]` shows above the buttons. Viewer: the button that opens the step is not there. Done: the dialog closes onto the new, empty process, focus on `[+ הוספת שלב]`.

### 4.2 תהליך — `…/processes/:processId`

Job: show the goal, the status and every stage in order; mark now and next.

<pre dir="rtl">
────────────── 375 · Hazorea while stage 4 was open ──────────────
‹ מתווה הקליטה                              ● פעיל   [⋯]
יצירת מתווה קליטה מוסכם, והעברתו בקלפי

✓ 1 גיבוש המתווה                      {מחוץ לאפליקציות}  ›
┃   ניסוח · צוות הקליטה
┃   ‹מה למדנו, שורה אחת›
✓ 2 הערות הצוותים                     {מחוץ לאפליקציות}  ›
┃   הערות · שאר הצוותים
✓ 3 הערות התושבים                                {Sign}  ›
┃   הערות · כל התושבים · ‹תאריכים›
● 4 שולחנות עגולים             עכשיו          {Join}×6  ›
┃   גיבוש הסכמות · תושבים שהוזמנו · ‹תאריך›
○ 5 Sign שני                   הבא    [↑3]      {Sign}  ›
┃   הערות
○ 6 הצבעה בקלפי                       {מחוץ לאפליקציות}  ›
┆   הכרעה · חברי הקיבוץ
◌   [+ הוספת שלב]   [{תכנון עם AI}]
⚑   [סיום התהליך]
</pre>

<pre dir="rtl">
────────────────────────── wide · Korazim, ended ──────────────────────────
כורזים › תהליכים › אמנות כורזים
אמנות כורזים                                                  ✓ המטרה הושגה   [⋯]
אמנות מוסכמות בנושאים שהתושבים ביקשו לשפר, חתומות בידי היישוב

✓ 1 שיפור / שימור        איסוף · כל התושבים · ‹תאריכים›          {Mass Consensus}    214 משתתפים  ›
┃   ‹מה למדנו, שורה אחת›
✓ 2 הרשמה לשולחנות       הרשמה · התושבים                         {Tables}      86 נרשמו ✎  ›
┃   ‹מה למדנו›
✓ 3 ערב שולחנות עגולים    גיבוש הסכמות · הנרשמים          [↑1]    {Join}×12     78 משתתפים  ›
┃   ‹מה למדנו›
✓ 4 אמנות               הכרעה · כל הקהילה                       {Sign}×12     ‹n› ✎  ›
    ‹מה למדנו›
⚑ המטרה הושגה · ‹הערת הסיום›                                          [פתיחה מחדש]
</pre>

- Primary action by state. No stages: `[+ הוספת שלב]` solid, "תכנון עם AI" beside it. בתכנון with stages: `[+ הוספת שלב]` solid. פעיל: the "עכשיו" row is the main thing; "הוספת שלב" turns flat. פעיל with every stage closed or skipped: `[סיום התהליך]` solid at the goal node. Ended: none; managers have `[פתיחה מחדש]` (flat).
- Wide: the path column is at most 56rem. When a stage is open beside it (section 4.5) each row shrinks to node, number, name and the now/next word.
- States. Empty: the head, then the dashed node with `[+ הוספת שלב]` and "תכנון עם AI"; no sentence. Goal missing: the prompt in the head (2.1), above the stages. Loading: head placeholder (two lines), four row placeholders on a rail. Error: "Process not found" with `[חזרה לתהליכים]`. Viewer: no buttons, no `[⋯]`; popups and links stay. Outsider: the picker. Ended: as drawn; the stages stay readable, and a manager can still correct text.
- The existing rating card for an AI-built plan stays directly under the head; the timed-actions list moves to the stage that holds the activity.

### 4.3 End the process (step on תהליך)

<pre dir="rtl">
────────────── 375: bottom sheet · wide: 30rem dialog ──────────────
סיום התהליך                                     [✕]
┃ אמנות מוסכמות בנושאים שהתושבים ביקשו לשפר, חתומות בידי היישוב
( המטרה הושגה | המטרה לא הושגה )
[ ‹הערת סיום, שורה אחת›                           ]
                          [בטל]   [סיום התהליך]
</pre>

The goal is quoted so the question is answered against its own words. Neither choice is chosen in advance; `[סיום התהליך]` is off until one is. Not red: the act is reversible. Error: the choice and the line stay, `[נסה שוב]`. Viewer: not offered. Done: the head and the goal node show the outcome; a toast says so, without Undo ("פתיחה מחדש" is the way back).

### 4.4 Add / edit stage (step on תהליך or שלב)

<pre dir="rtl">
────────────── 375: full-height sheet · Korazim stage 3 ──────────────
הוספת שלב                                       [✕]
[ חיפוש, או הדבקת קישור מכל אפליקציה               ]
  {Join} 12 פעילויות                           [✕]
שם השלב
[ ערב שולחנות עגולים                               ]
סוג השלב
( איסוף | הרשמה | ניסוח | הערות | ●גיבוש הסכמות | הכרעה )
מי מוזמן לשלב?
[ הנרשמים                                         ]
כלי            {Join} מפגש חי · Join
תאריכים        מ [ ‹..› ]   עד [ ‹..› ]
מבוסס על
[☑] 2 הרשמה לשולחנות     [☑] 1 שיפור / שימור
מה נעשה בחומר בדרך
[ מי יושב איפה לפי ההרשמה; כל שולחן קיבל את הנושא שלו ]
                                  [בטל]   [שמור]
</pre>

<pre dir="rtl">
────────────── wide: 52rem dialog, two columns ──────────────
הוספת שלב                                                              [✕]
[ חיפוש, או הדבקת קישור מכל אפליקציה   ]   │  מבוסס על
שם השלב   [ Sign שני               ]      │  [☑] 4 שולחנות עגולים
סוג השלב  ( … | ●הערות | … )              │  [☑] 3 הערות התושבים
מי מוזמן לשלב?  [                 ]       │  [☐] 2 הערות הצוותים   [☐] 1 גיבוש המתווה
כלי  ( ●מסמך | סקר המונים | מפגש חי |      │  מה נעשה בחומר בדרך
       הרשמה לשולחנות | דיון |            │  [ הפתרונות מהשולחנות עובדו ושולבו
       מחוץ לאפליקציות )                  │    במסמך משלב 3                    ]
תאריכים  מ [   ]  עד [   ]                │                       [בטל]   [שמור]
</pre>

- **One screen, two ways in.** The box takes a search word, an id or a pasted link, and (proposed, section 6) several links at once. A recognised link shows as one row under the box, sets the tool, and fills the name and the dates only if they are empty. Typed text is never overwritten. While activities are attached the tool shows as one fixed fact, as in the phone drawing; `[✕]` on the row brings the six choices back. "מפגש חי" opens a second choice, `( Join | Class )`.
- The tools are a group of ticks (a stage may use several, Tal 2026-12-06): a pasted link ticks its own and it stays ticked while the link is there. Only "מחוץ לאפליקציות" alone hides the box.
- Focus opens on the box when the process is marked as already happened, otherwise on the name. The phone order above is also the tab order; on wide the right column (sources) comes last.
- Sources list every earlier stage that is not skipped, newest first. The note field appears once one is ticked. A new stage's state is not asked: מתוכנן, or סגור in a process that already happened.
- Edit ("עריכת שלב"): the same step without the box; a tool can be unticked only while no activity of the stage runs on it.
- States. No earlier stage: the sources part is one line, "זה השלב הראשון". Lookup wait: a placeholder row under the box, announced politely; `[שמור]` waits for it. Link not recognised, or no access (the server decides): one line under the box; the form keeps everything. Viewer: not offered. Done: back on the process with the stage in place and in focus (proposed exception in section 6).

### 4.5 שלב — `…/stages/:stageId`

Job: lead and record one move: what it is based on, what runs, what came out.

<pre dir="rtl">
────────────── 375 · Korazim stage 3, closed ──────────────
‹ אמנות כורזים                                ✓ המטרה הושגה
אמנות מוסכמות בנושאים שהתושבים ביקשו לשפר, חתו…        {⌄}

[‹] שלב 3 מתוך 4 [›]              [✓ סגור ▾] [{עריכת שלב}] [⋯]
ערב שולחנות עגולים
גיבוש הסכמות · הנרשמים · ‹תאריך›
מפגש חי · Join

מה למדנו
┃ ‹מה שטל יכתוב›

מספרים עיקריים
12 פעילויות      78 משתתפים {Join}      ‹n› ‹כותרת› ✎      [+]

מבוסס על
2 הרשמה לשולחנות · 1 שיפור / שימור
┃ מי יושב איפה לפי ההרשמה; כל שולחן קיבל את הנושא שלו
שימש את
4 אמנות

פעילויות (12)            ( הכל 12 | פתוח 0 | סגור 12 )   [חיפוש]
שולחן 1 · ‹נושא›                     ■ סגור     9    [⋯]
שולחן 2 · ‹נושא›                     ■ סגור     7    [⋯]
שולחן 3 · חינוך                      ■ סגור     8    [⋯]
…
[+ קישור פעילות קיימת]
</pre>

<pre dir="rtl">
────────────────────────── wide · Hazorea stage 5, beside the path ──────────────────────────
הזורע › תהליכים › מתווה הקליטה › Sign שני
מתווה הקליטה                                                            ● פעיל
יצירת מתווה קליטה מוסכם, והעברתו בקלפי
✓ 1 גיבוש המתווה            │  שלב 5 מתוך 6                [○ מתוכנן ▾] [{עריכת שלב}] [⋯]
✓ 2 הערות הצוותים           │  Sign שני
✓ 3 הערות התושבים     ◎     │  הערות · [מי מוזמן לשלב?] · מסמך · Sign
● 4 שולחנות עגולים ◎  עכשיו  │                                              [פתיחת השלב]
○ 5 Sign שני          הבא   │  מבוסס על
○ 6 הצבעה בקלפי       ◎     │  4 שולחנות עגולים · 3 הערות התושבים
◌ [+ הוספת שלב]             │  ┃ הפתרונות מהשולחנות עובדו ושולבו במסמך משלב 3
⚑ [סיום התהליך]             │  שימש את   6 הצבעה בקלפי
                           │  פעילויות
                           │  ‹שם המסמך›            ○ טרם נפתח     [{פתיחה ב-Sign}] [⋯]
</pre>

- **Beside the path (wide).** The open stage's row is marked in the path; `◎` is the ring on its sources (3, 4) and on the stage it was used in (6). Pressing another row swaps the stage; the head's name closes it back to the full path.
- **Order follows the state.** מתוכנן and פתוח: based on → activities → key numbers → what we learned. סגור: what we learned → key numbers → based on → activities. דילגנו: the word and the reason, then whatever was recorded. Everything on this screen is words; icons are for actions and for the source of a number.
- **Content and controls are two things.** "מה למדנו" and the processing note are content: larger type, a side line, no box; a manager presses the text to write in place, and it is saved on leaving the field (a quiet "נשמר"). Buttons sit apart, smaller.
- **The stage's own head.** "שלב 3 מתוך 4" with ‹ › (hidden on wide, where the path is beside it); the state word is a button that opens the four states; `{עריכת שלב}`; `[⋯]`: הזז למעלה, הזז למטה, דילוג על השלב, הסרת שלב. The one solid button sits under the facts, not stuck to the bottom, so a phone never stacks two bars.
- **Primary by state**: as decision 5. With no activity: "קישור פעילות קיימת" is the solid one when the tool is Tables or Class, or the process already happened; otherwise "הוספת פעילות" (the existing create step with the stage's tool already chosen), and the other is flat beside it. Outside the apps: `[+ קישור או קובץ]`. On the last stage of a process that already happened, `[+ הוספת שלב]` (flat) ends the screen.
- **Activities.** A row: label, the activity's own title when it differs, live run state (the existing glyph and word), one number, `[⋯]`: הרץ (a live session), תוצאות (a survey), open in its app (new tab), שתף/י, הסרה מהשלב. The row opens the existing activity panel at `?activity=`. One activity: no count in the heading, no filter, no number on the row. Above eight: the state filter (one pill, with counts) and the search by label. Wide: the rows are a table (label, title, numbers, state, actions); a 420px panel opens over the inline end.
- **Outside the apps.** In place of activities:

<pre dir="rtl">
קישור או קובץ
‹תוצאות הקלפי›                          [{הסר}]     [+ קישור או קובץ]
מספרים עיקריים
‹n› ‹בעד› ✎       ‹n› ‹נגד› ✎       [+]
</pre>

- States. מתוכנן with no activity: the heading "פעילויות" and the two buttons, no sentence. "מה למדנו" empty: a one-line prompt in its place; on a closed stage it leads the screen and is the main action. Loading: head placeholder, then three block placeholders; numbers arrive last into fixed slots. Error: "Stage not found" with `[חזרה לתהליך]`. An activity that no longer exists stays as a row: its label, "הפעילות לא נמצאה", `[הסרה מהשלב]`. A broken source: one line inside "מבוסס על", "A source of this stage is no longer valid", with `[עריכת שלב]`. Viewer: no buttons; state words are plain text. Closed and skipped: as above.

### 4.6 Link an existing activity (step on שלב)

<pre dir="rtl">
────────────── 375: full-height sheet · Korazim stage 4 ──────────────
קישור פעילות קיימת                               [✕]
מסמך · Sign
[ חיפוש, או הדבקת קישור מכל אפליקציה               ]
[☑] ‹שם המסמך›               תווית [ שולחן 3 · חינוך ▾ ]
[☐] ‹מסמך אחר›
[☐] ‹מסמך אחר›
                                [בטל]   [הוספה (1)]
────────────── wide: 44rem dialog; the list at the start, the chosen ones with their labels at the end ──────────────
</pre>

The list holds only the stage's tool and what the manager administers. A pasted link adds its row at the top, already ticked. The label field opens a list of the labels used in this stage's sources ("שולחן 3 · חינוך"), so a charter takes its table's label with one press. States. Nothing of the manager's for this tool: the box and one line saying to paste a link. List wait: row placeholders. Lookup wait: a placeholder row. Not found, or not allowed for this organization: one line under the box. Already in another stage of this process: the row says which stage, with `[העברה לשלב הזה]`. Viewer: not offered. Done: the sheet closes, the new rows are in the list with their numbers, focus on the first.

---

## 5. Stage states at a glance

| State | Node | Word on the path | Main action on the stage | Notes |
|---|---|---|---|---|
| מתוכנן | ○ hollow | "הבא" on the first one only | add the activity, then "פתיחת השלב" | opening the first stage moves a process from בתכנון to פעיל |
| פתוח | ● filled | "עכשיו" | "סגירת השלב" | the place where P2's "סגירת השלב והמשך" will sit |
| סגור | ✓ | none; one line of "מה למדנו" | write "מה למדנו" if empty | what we learned and numbers lead |
| דילגנו | ⤼ beside the rail | "דילגנו" | none | reason on the second line; the state menu brings it back |

Skipping: the stage changes at once and a toast offers Undo; the skipped stage then asks, in place, for a one-line reason (optional). Removing: an empty planned stage goes at once with Undo. A stage with activities, text or numbers, or one that later stages are based on, asks first, in one sentence: the activities stay in their apps, and the later stages lose this source.

---

## 6. Entering a process that already happened: Korazim

Counted in actions: one press or one text entry (typed or pasted). Twelve tables.

| Step | Screen | Spec flow as written | With the proposals below |
|---|---|---|---|
| Create | תהליכים → New process: press, name, goal, tick, press | 5 | 5 |
| 1 שיפור / שימור | Add stage: press, paste, name, purpose, audience, save. Then "מה למדנו" | 9 (open the stage and go back) | 7 |
| 2 הרשמה לשולחנות | The same, plus source, note, two typed numbers, "מה למדנו" | 17 | 14 |
| 3 ערב שולחנות עגולים | The same, plus 12 sessions with labels, two sources | 58 | 21 |
| 4 אמנות | The same, plus 12 documents with the same labels | 57 | 20 |
| End | סיום התהליך: press, outcome, note, confirm | 4 | 5 on a phone, 4 on wide |
| **Total** | | **150** | **72** |

What cuts them, in order of weight:

1. **Several links in one paste.** The box takes many links at once (one per line or separated by spaces); all become activities of the stage. Twelve sessions are one paste instead of twelve rounds of press, paste, label, confirm. Links of different tools are accepted (a stage may use several tools, 2026-12-06); only a refused link stops the paste.
2. **Labels in one pass, on the stage.** After such a save the stage opens with the first label field in focus; Enter moves to the next row. In stage 4 each field offers stage 3's labels, so a charter takes "שולחן 3 · חינוך" with one press, and the two activities are tied by the same label as the spec asks (Q4), with no retyping.
3. **Stay on the stage.** In a process marked "כבר קרה", saving a stage lands on that stage, where the labels, the numbers and "מה למדנו" are waiting, and the stage ends with `[+ הוספת שלב]`. The manager walks stage to stage without returning to the process. On wide the path is beside the stage anyway.
4. **The stage before is ticked in advance** under "מבוסס על" (true for every stage of both reference processes). It is a visible, editable default, not a hand-off.
5. **No save press for text and numbers.** "מה למדנו", typed numbers and labels are saved on leaving the field.

Not proposed: guessing the purpose from the tool. The spec gives the purpose to the manager, and it is one press.
Hazorea, with the same proposals and one session at the tables: about 67 actions; three stages need no link at all.

---

## 7. Accessibility

- **Structure.** One `h1` per screen: the process name on the process screen, the stage name on a stage (the head's process name is then a link inside `header`). Blocks ("מבוסס על", "פעילויות", "מספרים עיקריים", "מה למדנו") are `h2`. The path is an `ol`; each row is an `li` whose link's name reads in full: "שלב 4, שולחנות עגולים, פתוח, עכשיו, גיבוש הסכמות, 6 פעילויות".
- **Keyboard order, process screen.** Top bar → side menu → trail → head (name, goal, `[⋯]`) → the rows in order (name link, `[↑n]`, `{ⓘ}`, `[⋯]`) → הוספת שלב → תכנון עם AI → סיום התהליך. Stage screen: head → ‹ › → state → edit → `[⋯]` → the solid button → the blocks in the order drawn → the activity rows (the row, then its `[⋯]`). Menus: arrows move, Escape closes and returns focus to the button. The now and next rows need no shortcut: the screen is short and they are scrolled into view.
- **Focus.** A step opens with focus on its first field (4.1, 4.4) and holds it (the existing `useDialogMechanics`). Escape and a backdrop press close it unless a save is running or text was typed (then it asks once). On close, focus returns to the button that opened it. After a save it goes to what was made: the new stage's row, the new activity's row, or the stage's `h1` when the screen changes. A removed row passes focus to the row before it.
- **Never colour alone.** State is a shape and a word: ○ ● ✓ ⤼ for stages, ○ ● ❄ ■ (existing) for activities, ○ ● ✓ ✕ for the process; each has its word in a popup or on screen and in the accessible name. Now and next are words. A source is a solid or dashed line plus a number. Typed and live differ by a glyph and an underline. Chosen choices are solid and carry `aria-checked`.
- **Contrast, tokens only.** Text: `--text-title`, `--text-body`, `--text-meta` (4.8:1) on `--card-default`; nothing important is set in `--text-faint` or with opacity. State tags: `--status-*-ink` on `--status-*-wash`. Nodes and the solid rail: `--status-open-dot`, `--status-closed-dot`, `--text-title` (3:1 against the page as graphic objects); the resting rail `--border-light` is decoration. Solid button: `--btn-primary-text` on `--btn-primary`. Flat button: `--text-title` on `--wash-primary`. Links: `--text-link`. Focus: the shared `focus-visible` mixin. High contrast: flat buttons and choices take an outline in place of the tint.
- **Touch and motion.** Targets at least 44px (rows use `--studio-row-min-height`); small marks get a padded press area. Popups also open on long press and on focus. Reduced motion removes the scroll to "עכשיו" and every transition.
- **Languages and direction.** Logical properties only. Names and typed text in `bdi dir="auto"`; tool names and links `dir="ltr"`; Western digits; ‹ › and the up mark flip with direction. All seven languages.
- **Announcements.** Lookup and save marks are polite live regions; errors are `role="alert"`; mismatch lines are `role="status"`.

---

## 8. Components, in build order

Studio's atomic SCSS lives in `apps/studio/src/styles/{atoms,molecules,organisms}`; React wrappers in `components/atomic`. SCSS first, BEM, tokens only. New stage-state tokens (`--stage-planned-*`, `--stage-open-*`, `--stage-closed-*`, `--stage-skipped-*`) are derived in `_tokens.scss` from the existing `--status-*` ones.

| # | Component | Level | Reused / new | BEM block |
|---|---|---|---|---|
| 1 | `Tag`, `StatusPill` (activity run state) | atom | reused; `Tag` gains process-status and stage-state modifiers | `.tag` |
| 2 | StageMark: the node, four states, two sizes | atom | new | `.stage-mark` |
| 3 | FactIcon: a bare glyph with a popup, over the shared `.tooltip` | atom | new | `.fact-icon` |
| 4 | KeyNumber: value, caption, source mark, editable variant | atom | new (beside `ProgressStat`, which stays for live funnels) | `.key-number` |
| 5 | ChoiceGroup: a radiogroup over the shared `.segmented-control`, with a wrapping modifier (purpose, outcome, tool) | atom | new wrapper, shared styles | `.segmented-control--wrap` |
| 6 | `Button`, `Input`, `Checkbox`, `SegmentedControl`, `EmptyState`, `Skeleton`, `Badge` | atoms | reused | — |
| 7 | ProcessHead: name, goal, status, menu | molecule | new (replaces `QuestionHeader`) | `.process-head` |
| 8 | StageRow: one row of the path | molecule | new | `.stage-row` |
| 9 | ProcessCard, with the row of nodes; `QuestionCardGrid` keeps the grid | molecule | new (replaces `QuestionCard`); grid reused | `.process-card` |
| 10 | StageSources: "מבוסס על", the note, "שימש את" | molecule | new | `.stage-sources` |
| 11 | StageNote: one quiet line with one action (mismatch, broken source, missing activity) | molecule | new | `.stage-note` |
| 12 | ActivityFinder: the box, the recognised rows, the list (lifted out of `AddExistingQuestionModal`, with `parseQuestionRef`) | molecule | new from existing code | `.activity-finder` |
| 13 | `ActivityBoard`, `ActivityRow` | molecule | reused, two additions: a label cell, and no type or order cell inside a stage | `.activity-board`, `.activity-row` |
| 14 | `ActivityTypePicker`, `TypeCard`, `getActivityPresentation` | molecule | reused; the presentation map gains Tables, Class and outside | `.type-picker` |
| 15 | `Breadcrumb`, `ToastUndo`, `Notice`, `ShareHub`, `QRCodePanel`, `StatusControl`, `ScheduledTimeline`, `ConfirmDialog`, `SimpleModal`, `ModalFrame` | molecules | reused as they are | — |
| 16 | ProcessPath: the list on its rail, the add node, the goal node, the compact variant | organism | new (replaces the board on the process screen) | `.process-path` |
| 17 | StageForm: the body of add / edit stage | organism | new | `.stage-form` |
| 18 | `AppShell`, `StudioPage`, `FacilitateDrawer` / `DashboardDrawer`, `AddActivityModal`, `OnboardingCard`, `PlanRatingCard` | organisms / page parts | reused; the side item "שאלות" becomes "תהליכים"; the drawer's way back is the stage; `AddActivityModal` opens with the stage's tool already chosen | — |
| 19 | Pages `Processes`, `Process`, `Stage`; steps `NewProcessStep`, `StageStep`, `LinkActivityStep`, `EndProcessStep` | pages | new; layout-only `.module.scss` beside each | — |

Retired from Studio screens: `OrgQuestions`, `QuestionDashboard`, `QuestionHeader`, `QuestionCard`, `NewQuestionModal`, `EditQuestionModal`, `AddExistingQuestionModal`, `EmptyActivities`, `LinkedSurveyCard` (a linked survey is now an activity row).

Where P2 and P3 will sit, so nothing moves: "סגירת השלב והמשך" takes the place of the open stage's solid button. Help built on sources (draft from results, copy the document) is a flat button under the note in "מבוסס על". Creating a Tables registration or a Class lesson from Studio is the "הוספת פעילות" button those stages already lack. "תוכניות שמורות" is a third side item under אנשים, with "save as a plan" in the head's `[⋯]`. The updated AI planner keeps its two doors: beside "תהליך חדש" and beside "הוספת שלב".

---

## 9. What the spec made awkward, and labels it lacks

Reported, not changed.

1. **Now and next have no label.** §5 says they are marked; §3 has no words. Used here: "עכשיו", "הבא" ("Now" is a new key; "Next" exists). Without them the row would repeat the state words.
2. **No verb for moving a stage.** §3 gives the four states as adjectives and one verb ("Skip this stage"). The main action needs "פתיחת השלב" and "סגירת השלב" (P2 already says "סגירת השלב והמשך"). Without them the only control is the state menu.
3. **A skip reason and a closing note have no field.** §7 shows both ("with the reason if written", "one closing line"); §2 stores neither, and neither has a label. Used here: "למה דילגנו?", "הערת סיום".
4. **Key numbers have no shape.** A typed number needs a value and a caption; the spec names only `keyNumbers`. Labels missing: "הוספת מספר", "הוקלד ביד", "מתעדכן מ-{{tool}}".
5. **Two of the three mismatch sentences have no key** (stage open and all activities closed; stage planned and an activity open).
6. **The activity's short label has no field label** ("תווית"), nor has the stage's name field ("שם השלב"). "From" and "Until" have keys but no Hebrew ("מ", "עד").
7. **Most of §3's "Keys to add" have no Hebrew.** Used here, for Tal to confirm: עריכת שלב, הסרת שלב, דילוג על השלב, הסרה מהשלב, הוספת מטרה, חזרה לתהליך, חזרה לתהליכים, העברת התהליך לארכיון, "{{count}} שלבים", "שלב {{n}} מתוך {{total}}", and the three empty and error lines. Also missing as keys: "זה השלב הראשון", "העברה לשלב הזה", the remove-stage question, the not-recognised-link line, the mixed-tools line, the no-activities-for-this-tool line.
8. **Share, Send update and the participant preview lost their place.** They sit on today's question header; §7 gives them no screen. Placed in the head's `[⋯]` (share, send update); the preview is left out of P1 until the IA says where it lives.
9. **"התהליך הזה כבר קרה" must be stored** (at least until the process ends) for the defaults in §6 and for proposals 3 and 4 above. The spec describes it as a tick in the step only.
10. **Three proposals touch IA wording**: several links at once (§7 says "find one existing activity"); landing on the stage after a save in a process that already happened (§7 says "back on the process"); the previous stage ticked in advance as a source (rule 1 says nothing passes by itself; the tick is a default the manager sees and can clear).
11. **"Stage n of total" with two open stages** has no rule. Used here: the first open one. With none open: the count only ("4 שלבים").
12. **A legacy stage has no purpose** (A1). Its row simply has no purpose word; the stage shows "סוג השלב" as a flat button that opens the edit step.
13. **Buttons and motion, for the design-system pass.** Studio's `secondary` button is a bordered pill; `ui-polish` asks for a flat tinted one with no border. Its calm durations (menu 0.32s, panel 0.42s) are longer than `--motion-base` and `--motion-slow`. Both need a decision on tokens before build, not local styles.
