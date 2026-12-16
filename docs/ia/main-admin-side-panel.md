# Main: Admin side panel ("Answer settings") — IA spec

Status: implemented (branch feat/main-admin-side-panel, 2026-12-16). Deviations in §10.
Date: 2026-12-16
Supersedes: the **Ballot** choice labels in `main-question-clarity.md` §3.4 (two choices renamed, see §3.3). Everything else there stands.

Scope: `TopAnswersPanel` + `EvaluationModeRows`, and the names shared with Host tools, Advanced settings and Map settings. Names, grouping, order, icon concepts. No setting, field or permission changes. Findings come from reading the code; nothing was checked in a browser.

## 0. Defects today (most severe first)
1. **Ten choices have no visible name.** "How people rate" and "Rank by" are emoji only. Names sit in `title`, which a phone never shows. The active scale is named below its row; the active order is not named at all.
2. **In Hebrew two settings share one word.** "Rank by" is דירוג לפי and "How people rate" is איך אנשים מדרגים. דירוג is this app's word for rating, so the order setting reads as a rating setting.
3. **The title covers a third of the content.** "Top answers" also holds how people respond, the rating scale, the ballot and the list order.
4. **Up to six equal sections, no grouping.** "Rank by", "Score answers by" and "Which answers count as top" sound alike; nothing says the first orders the list and the other two pick the top answers.
5. **The panel can show the wrong order.** With nothing stored, `getActiveRankBy` lights "By agreement", while the list (`SuggestionCards`), its sort chip and Advanced settings use Newest first. "Most updated" and "Backend order", set in Advanced settings, light nothing.
6. **Three gears on one screen.** Header "⚙ Host" (sheet), floating gear (this panel), Menu → Settings (the Host tools page). Nothing says which is which.
7. **Two help lines are not true.** "Sets the order everyone sees": readers can re-sort, score orders fall back to newest for anyone who may not see scores, large questions can open on the Rate view, and the ballot ignores it. "Highlighted for everyone": `resolveCardMarks` hides the mark until that person may see scores.
8. **One setting, several names** across surfaces (§3.5). Advanced settings even shows the response mode twice, as "How do participants respond?" (`InstantSettings`) and "Evaluation method" (`EvaluationModeControls`).
9. **"Voting" names two things**: a stage in Host tools and a way of responding here. Choosing it here does not move the stage.
10. **Silent loss.** Choosing any other order deletes a saved hand-placed order (`setRankBy` writes `manualOptionOrder: null`).
11. **Hebrew that misleads.** המובילות הבודדות reads "the lone leaders"; אהבו פחות לא אהבו reads "loved less, did not love"; in Advanced settings "By most liked" is על פי הרוב ("by majority").

## 1. Audiences
- **Host** (admin or creator), often on a phone, mid-session. Goal: change how answers are rated, ordered or marked without leaving the question. Must never see an unnamed choice, or two names for one setting.
- **Participant**: feels the effect, never sees the panel (permissions unchanged).

## 2. What the panel is
**Answer settings / הגדרות תשובות**: how this question's answers are rated, ordered and marked. It pairs with **Map settings / הגדרות מפה**: each drawer adjusts the screen behind it.
**Host tools / כלי מארח/ת** runs the session: the stage, what participants may do, people, data, every other setting.
Two doors are right, because the jobs differ. Two identical gears are not. The gear belongs to Host tools and Settings; both drawers use one different concept, "adjust what is on this screen".

Where the voting controls live (nothing moves):

| Control | Answer settings | Host tools sheet (its sections in brackets) | Advanced settings |
|---|---|---|---|
| Vote for one answer (mode) | yes | through the Voting stage | yes |
| Answers shown in voting (the rule) | when voting; 3 choices | when voting; 2 choices, the third only if already in use | always; 3 choices |
| Which answers count as top | yes | no (Results section) | yes |
| Participants can add answers | when voting | always | no (Live now section) |
| Answers in the vote: {n} | no | when voting | no |
| Combine similar answers; hide or combine one by one (`BallotEditor`) | no | when voting | no |

So Answer settings holds the **rule** for the ballot; Host tools also holds work on **single answers**. The drawer must not imply it can edit the ballot's list. `components/vote/` has no host controls; it only counts votes for combined answers.

Every setting is a field on the question `Statement`; no new object. Responding: `evaluationSettings.evaluationUI`; `statementSettings.evaluationType` + `ratingMode`; `inVotingGetOnlyResults` + `votingOptionsSource`; `enableAddEvaluationOption` + `enableAddVotingOption`. Order: `statementSettings.defaultSortType`, `manualOptionOrder`. Top answers: `resultsSettings.resultsBy`, `cutoffBy`, `numberOfResults`, `cutoffNumber`

## 3. Labels
"value" = keep the key, change its text. "new" = new key. "as is" = reuse unchanged. Changes go in all 7 language files. Hebrew marked (?) needs a native read.

### 3.1 Panel and groups
| Concept | EN | HE | i18n key | Icon concept |
|---|---|---|---|---|
| Panel title and handle name | Answer settings | הגדרות תשובות | new `Answer settings` | adjust this screen |
| Group 1 | Responding | איך מגיבים | new `answerSettings.responding` | a person taking part |
| Group 2 | Order | סדר | new `answerSettings.order` (`Order` is untranslated in 5 languages and shared) | a list being ordered |
| Group 3 | Top answers | התשובות המובילות | `Top answers`, as is | leading, marked out |

### 3.2 Settings
| Setting | EN | HE | i18n key | Icon concept |
|---|---|---|---|---|
| Response mode | How do participants respond? | איך המשתתפים מגיבים? | as is | none; the group icon carries it |
| Scale | Rating scale | סולם דירוג | as is | a scale with steps |
| Ballot | Answers shown in voting | תשובות שמוצגות בהצבעה | `Options shown in voting`, as is | a ballot list |
| Add switch | Participants can add answers | המשתתפים יכולים להוסיף תשובות | as is | add |
| Order | Answer order | סדר התשובות | new `Answer order` | none; the group icon carries it |
| Metric | Top answers are chosen by | התשובות המובילות נבחרות לפי | `Score answers by`, value | measure |
| Cutoff | Which answers count as top | אילו תשובות נחשבות מובילות | as is | a cut-off line |
| Slider, count | Number of answers | מספר התשובות | new `Number of answers` | none |
| Slider, score | Minimum score | ציון מינימלי | `Minimum score`, value (HE) | none |

### 3.3 Choices
Every choice shows its name as text, always. The icon supports the name and never replaces it.

| Choice | EN | HE | i18n key | Icon concept |
|---|---|---|---|---|
| Mode: rate | Rate answers | דירוג תשובות | `Rate ideas`, as is | rating a card |
| Mode: vote | Vote for one answer | הצבעה לתשובה אחת | `Vote for one`, value | casting a vote |
| Scale: range | Agree - Disagree | מסכימים - מתנגדים | `Agree - Disagree`, value (HE) | for against against |
| Scale: reactions | Emoji reactions | תגובות אימוג'י | as is | a smiling face |
| Scale: thumbs | Thumbs up or down | אגודל למעלה או למטה | as is | thumbs up and down |
| Scale: like | Likes only | לייקים בלבד | as is | a heart |
| Scale: voice | Community Voice | קול הקהילה | as is | a group of people |
| Ballot: all | All answers | כל התשובות | new `ballot.all` | the whole list |
| Ballot: top | Only the top answers | רק התשובות המובילות | `ballot.topOnly`, as is | same as group 3 |
| Ballot: positive | Only answers rated positively | רק תשובות שדורגו בחיוב | `Only options selected in the card-stack evaluation`, value | positive rating |
| Order: agreement | By agreement | לפי הסכמה | as is | agreement |
| Order: average | By average rating | לפי דירוג ממוצע | as is | average |
| Order: random | Random | אקראי | as is | shuffle |
| Order: newest | Newest first | החדשות ביותר תחילה | as is | recent in time |
| Order: by hand | Host's order | הסדר של המארח/ת | `Host's order`, value (HE) | placed by hand |
| Metric: agreement | Agreement score | ציון הסכמה | as is | agreement |
| Metric: likes | Most liked | הכי אהובות | as is | a heart |
| Metric: net | Liked minus disliked | בעד פחות נגד (?) | `Liked minus disliked`, value (HE) | plus and minus |
| Cutoff: count | A set number | מספר קבוע | `The top few`, value | a count |
| Cutoff: score | Above a score | מעל ציון | `Above a score`, value (HE) | a threshold |
| Action under Host's order | Reorder manually… | סידור ידני… | as is | none |

### 3.4 Effect lines
One short line each, only where the label cannot carry it. Remove "What each participant taps on an answer".

| Where | When | EN | HE | Key |
|---|---|---|---|---|
| Response mode | always | This changes the main screen everyone sees | זה משנה את המסך הראשי שכולם רואים | as is |
| Scale, active choice | Agree - Disagree | Five faces, from against to for | חמישה פרצופים, מנגד ועד בעד | `5 faces, from…`, value |
| | Emoji reactions | Five positive steps, no "against" | חמש דרגות חיוביות, בלי "נגד" | `Five positive steps…`, value |
| | Community Voice | Four steps: how much I relate to the answer | ארבע דרגות: כמה אני מזדהה עם התשובה (?) | `Respectful 4-level…`, value |
| Add switch | on, ballot not "All answers" | New answers join the vote as soon as they are added | existing | `ballot.newAnswersJoin`, as is |
| Answer order | mode is not Vote | The order the list opens in. People can re-sort for themselves. | הסדר שבו הרשימה נפתחת. כל אחד יכול למיין לעצמו. | `Sets the order everyone sees…`, value |
| | mode is Vote | The ballot does not use this order. | ההצבעה לא משתמשת בסדר הזה. | new `answerSettings.orderNotInVote` |
| | Host's order is active (replaces the two above) | Choosing another order deletes this one. | בחירה בסדר אחר תמחק את הסדר הזה. | new `answerSettings.orderWillDelete` |
| Which answers count as top | voting, ballot is top only | Only the answers that count as top are put to the vote | existing | `ballot.topOnlyHint`, as is |
| | otherwise | Top answers get a mark. People see it once they can see results. | התשובות המובילות מקבלות סימון. רואים אותו מי שכבר יכולים לראות תוצאות. (?) | `Top answers are highlighted…`, value |

The slider shows agreement scores as whole numbers with no "%" (`main-question-clarity.md` §3.3). The suffix lives in `resultsRangeConfig.ts`, so Advanced settings gets the same fix.

### 3.5 Synonyms to retire
| Keep | Retire | Where |
|---|---|---|
| How do participants respond? | Evaluation method / שיטת הערכה | this panel, `EvaluationModeControls` |
| Rate answers · Vote for one answer | Card stacks / ערימות כרטיסים · Voting / הצבעה as a mode (it stays as the stage name) | same |
| Rating scale | How people rate | this panel |
| All answers · Only answers rated positively | Show all options · …card-stack evaluation, hint included | `helpers/ballot.ts` (feeds all three surfaces) |
| Answer order | Rank by / דירוג לפי; Default Sort Order for Options | this panel, `VisibilitySettings` |
| By agreement · Newest first · Most updated | Highest Consensus · Newest First · Most Recently Updated (no EN or HE entry for these) | `VisibilitySettings` |
| Host's order | Hand-placed order / סדר ידני | this panel |
| Top answers; Top answers are chosen by, with its three metrics | Options Selection Criteria; How to evaluate and select top options; By Consensus, By most liked, By sum liked - disliked | `ChoseBySettings` |
| Which answers count as top, with its two choices and slider names | Method of selecting leading options; Top results; Above specific value; Top options to be selected; The score to be considered as a top option | `ChoseBySettings` |
| Combine / איחוד | Integrate Similar, Integrate Similar Suggestions / שילוב (values) | `SolutionMenu`; the window `BallotEditor` opens |
| Hide or combine answers / הסתרה ואיחוד של תשובות (value of `ballot.editList`) | Choose answers one by one: it hides and combines, it does not choose, and it sounds like a fourth ballot choice | `BallotEditor` |
| ציון (score) | ניקוד | this panel |

## 4. Hierarchy (role: Host)
```
0 Home
1   Question
2     Answer settings (drawer)
3       Responding
          How do participants respond?    Rate answers · Vote for one answer
          Rating scale                    only when mode is Rate
          Answers shown in voting         only when mode is Vote
          Participants can add answers    only when mode is Vote
3       Order
          Answer order                    5 choices; "Reorder manually…" when Host's order is active
3       Top answers
          Top answers are chosen by       3 choices
          Which answers count as top      2 choices + one slider
2     Host tools (sheet; ballot list work while voting) → 3 Host tools sections
2     Maps → 3 Topics map → Map settings (drawer)
```

The order follows the life of an answer: people respond, the list is ordered, the top ones are marked. All groups stay open; nothing moves behind an extra tap.

## 5. Navigation and tasks
The handle appears where it does today, with no deep link. Back: close button, backdrop, Escape. The reorder window returns to the drawer. The handle's name must be discoverable without hover.

Tasks: change the rating scale (2 steps: open, tap a named scale); put only the top three to the vote (4: open, Vote for one answer, Only the top answers, set the number to 3); order by hand (4: open, Host's order, arrange, Save order).

## 6. States
| State | What shows |
|---|---|
| Not a question (panel mounted on a statement) | Responding keeps only Rating scale, as today |
| Mode is Approve or Group similar (set in Advanced settings) | Today neither mode is lit. Name the mode that is on (keys `Approve`, `Group similar`), plus the existing "Rating scale is set automatically for this mode" |
| Mode is Vote | No Rating scale and no "set automatically" line |
| Nothing stored for order | Newest first is lit, matching the list (defect 5) |
| Order is Most updated or Backend order | Name the stored order; light none of the five |
| Cutoff is `all` | Neither choice is lit, as today |
| Loading, empty, save failed | Nothing shown, as today (failed saves: §8, question 6) |

## 7. Shared icon concepts
| Concept | Surfaces that must match |
|---|---|
| Agreement | Answer order, metric, list sort sheet (`AnswerSortControl`, handshake today), Map settings filter |
| Average rating | Answer order, Map settings filter. Not the bars of the Host tools "Results" section |
| Shuffle · Newest | Answer order, list sort sheet. Newest is sparkles today, which also marks AI (`ballot.combineAll`): use a time icon in both |
| Five rating scales | This panel, `InstantSettings`. Today the smile means Agree - Disagree there and Emoji reactions here |
| Rate · Vote modes | This panel, `InstantSettings`, `EvaluationModeControls` |
| Top answers | Group 3, the ballot choice, `ChoseBySettings` |
| Ballot choices · Add answers | This panel, Host tools, Advanced settings |
| Adjust this screen | Both drawer handles |
| Gear | Host chip, Menu → Settings only |

**Map settings, minimal changes:** (1) the new handle concept; (2) agreement and average icons on the filter choices; (3) "Minimum consensus" becomes "Minimum score", by switching the key in `MapAdminPanel` and `MapControlCard`, not the shared text (Studio uses it); (4) its agreement value loses the "%". Grouping stays.

## 8. Open questions and assumptions
For the owner:
1. "Evaluation method" and "Card stacks" came from card IjkqnnmS. OK to replace them with "How do participants respond?" and "Rate answers", which Advanced settings already uses?
2. Should choosing Vote here also move the stage to Voting? Today it does not, so the stage bar and the screen can disagree.
3. Switching to Vote and back resets the scale to the five faces (`setParticipationMode`). Keep the earlier scale?
4. The Results tab always ranks by agreement score, even when top answers are chosen by "Most liked". Intended?
5. The drawer is not offered on the Results tab, where leading answers are shown. Add it?
6. Should a failed save be shown, as Host tools does?
7. Should "Participants can add answers" also show here when people rate?
8. While voting, should this drawer show "Answers in the vote: {n}" with a link to the hide and combine list in Host tools? Today nothing here says that list exists.
Assumptions: defect 5 is a display fix (nothing is written); if it counts as behaviour, leave it out. The Join app's facilitator panel mirrors some of these controls and is out of scope.

## 9. Handoff to UX
Fixed by this spec: names, grouping, order, what shows when, visible text on every choice, one icon per concept, the gear reserved for Host tools and Settings.
Yours to decide: the glyphs; how five named choices fit a 320px drawer in Hebrew; how group, setting and choice differ in weight; whether the handle carries a visible word; how the active choice reads without colour alone.
Build note: `TopAnswersPanel.test.tsx` queries the old names. Code names may stay.

## 10. As built: deviations from this spec
Owner decisions applied: question 1 yes (spec names); defect 5 is display only (nothing written); questions 2-8 left open.

1. **Every choice set is a vertical list**, one choice per row, icon then name, check on the chosen row. The two-up "pair" layout cramped names in Hebrew and German at 320px, so nothing is side by side. Only the map's detail level (three short words) stays a row of pills.
2. **The handle stays icon-only** (sliders glyph), named by `aria-label` and tooltip "Answer settings" / "Map settings". The name is shown as the drawer's title. A visible word would cover answers on a 390px phone.
3. **Cutoff is `all`**: neither choice is lit, as §6 says, and the slider is also hidden, since there is no number to set.
4. **"Most joined" and "Most updated"** (orders set elsewhere) are named in a "Now:" note under the order list, like modes set in Advanced settings. Backend order is named "System order" (new key `answerSettings.backendOrder`).
5. **Scale effect line** only for the three scales whose name does not say it all (agree/disagree faces, emoji reactions, community voice). Thumbs and likes have no line.
6. **Focus**: opening a drawer moves focus to its close button; closing returns it to the handle. Arrows move between choices without saving; Enter, Space or a click saves.
7. **Vote icon** (`CONCEPT_ICONS.voteForOne`) is also on the "Participants can rate and vote" switch in the legacy Instant settings, which is the same concept.
8. **Not done**: the SolutionMenu "Integrate Similar" rename (not Host tools, Advanced or Map); "Show all options" text (still used by `SelectiveOptionsList`; the ballot now uses new key `ballot.all`); the shared "Minimum consensus" text (Studio uses it; main app switched to "Minimum score").
9. **Map toggles** keep their old look but now have a 44px hit area through the shared drawer styles; no other restyle.

Shared pieces: `src/view/components/atomic/molecules/AdminDrawer/` (AdminDrawer, ChoiceGroup, DrawerGroup/DrawerSetting/DrawerSwitch), styles `src/view/style/molecules/_admin-drawer.scss` and `_choice-group.scss`, icons `src/view/components/icons/conceptIcons.ts`.

## 11. Map settings: answer filter (added 2026-12-16, Tal's review)

**One name.** On the map an answer is an answer, never a response. Group "Filter answers" (סינון תשובות); "Answer card size"; "made from N answers" on cluster pills and in the setting that shows it; the Advanced settings map card says the same. These keys are read only by the main app, so their text changed in place. "Minimum words per response" is also read by MC and keeps its text (its Hebrew already says תשובה).

**Choices, in this order:** None · Top answers (Award icon, the same as the Top answers group) · Agreement score · Average rating (full star).

| Choice | Shows under the choices |
|---|---|
| None | nothing |
| Top answers | slider "Number of answers" 1–20 (default 6); line "Ranked the way this question picks its top answers." |
| Agreement score / Average rating | slider "Minimum score" / "Minimum rating"; line "Only show answers at or above this score" |
| any filter, results off | plus "Results are off, so this filter applies once results are on." |
| any filter, results on, question not settled | plus "Participants see the filtered map only after they rate." |

**Who sees the filter.** Which answers pass a filter shows the ranking, so all three filters rest (the full map shows) until the viewer may see the question's scores (`canSeeScore`): after rating, or as a host.

**What Top answers shows:** the question's N top answers, ranked by the question's own "Top answers are chosen by", over the whole question, not per theme. Candidates follow the server's chosen-answer rules: not hidden, not a theme, not an answer a visible AI proposal stands in for. Ties go by id, as on the server. Clusters left with nothing visible drop off; a just-added answer stays visible for the usual grace period. The number is the map's own and never changes the question's top-answer count.

**Storage:** `statementSettings.map.topAnswersLimit` (above 0 = on). While on, `filterMetric` is stored as 'none', so builds that predate it show everything. Choosing another filter writes 0. A stored score filter wins over a leftover limit, since an older build writes only `filterMetric`. A viewer's "only me" filter carries the same field; filters saved before it load as before. One helper, `ClusterMap/mapFilter.ts`, turns the stored fields into the filter for both settings surfaces and the board.

**Scroll report ("can't scroll to the bottom").** The drawers scroll to their end with wheel and touch at 1100×700, 1440×800, 390×664 and 390×844. What hid the end was the listener debug box (bottom-right, above every drawer), shown on localhost and in production for one account. It now sits under drawers, sheets and modals.
