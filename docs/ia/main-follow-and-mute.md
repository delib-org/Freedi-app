# Main app: Follow and mute — IA spec

Status: approved by Tal 2026-12-17 (with the recommendations of section 12). Built on local `dev`, not deployed.
Date: 2026-12-17
Source: `docs/plans/refactoring/follow-architecture-plan.md`, section 2 and step 4
Supersedes: in `main-option-notify-prompt.md`, only the settings panel part and "Answer-level panels are unchanged". The prompt itself stays.

**In short.** A question has one choice with three levels: Everything, Normal, Quiet. An answer has one switch: Follow or Mute. Each sits in the header menu of its own screen. How notifications arrive (in the app, push, email) stays in the same panel, below the level.

## 0. Today, and what is wrong (most severe first)

In the header menu of every space, question and answer there is a "Notifications" row (`QuestionHeaderBar.tsx:140`). It opens one panel with three channel switches. On a question it also has two ticks: "Replies to my answers" and "New answers to this question".

| # | Defect | Where | What a person experiences |
|---|---|---|---|
| 1 | Switches that save nothing. Without a record on the question or answer, the write is skipped silently and the switch stays on | `setSubscriptions.ts:353-365`, `NotificationPreferences.tsx:110-115` | Dana is in the space and opens a question. The panel shows in-app and both ticks on, but she hears nothing about new answers. She turns email on; nothing is saved |
| 2 | Most people have no record on a question. Entering creates one only on the level that controls access, usually the space | `useAuthorization.ts:133-151`, `entryVerdict.ts:33-38` | "Normal is the default" is true today only for hosts, the question's author and people who already chose |
| 3 | Quiet on a question would not be quiet. The server checks the setting only on the direct parent's record | `notifyStatementSubscribers.ts:89`, `subscriberDelivery.ts:71-75` | Yossi silences a question and still gets every reply to his answer in it |
| 4 | "Not now" on the first-answer prompt starts notifications. It creates a question record with in-app on and no choice, which the server reads as "tell me about new answers" | `answerNotifyChoices.ts:69-75, 129-133` | Someone declines and then gets a notice for every new answer |
| 5 | Two places for one setting, which do not show each other. My subscriptions writes "Mute"; the question panel never reads it | `SubscriptionManager.tsx:21`, `useBranchBell.ts:54`, `NotificationPreferences.tsx:73-80` | Muted in one place, everything looks on in the other |
| 6 | The email switch does nothing until email is also turned on under Me → Notifications, and the panel does not say so | `subscriberDelivery.ts:81-82` | Email is on, and no email arrives |
| 7 | "Follow Me" (a host leads people to a screen) is in the same menu. In Hebrew, "עקוב אחרי" reads like the new Follow | `HeaderMenu.tsx:249-253` | A host on an answer would see two "follow" rows with unrelated meanings |
| 8 | A host's reminder ignores the silence setting | `fn_nudgeQuestionSubscribers.ts` (no check of it) | Quiet, and a reminder still arrives |
| 9 | Synonyms: Notifications, Notification settings, Subscriptions, Mute, Off, Pause | section 3 | Six words for three things |

Dead code, to remove while building: `NotificationSubscriptionButton.tsx` and `QuietHoursSettings.tsx` (never imported), `NavButtons.tsx` (only used by `StatementTopNav.tsx`, which nothing renders), `updateBranchPreference` in `db_branchPreferences.ts:11` (never called with a branch, never read by the server), `updateInAppNotifications` in `fn_notifications.ts:51` (not exported). The live sender is `notifyStatementSubscribers.ts`.

## 1. Audiences

| Audience | One-line goal | Must never see |
|---|---|---|
| Participant | Hear about what matters to me, silence the rest | A switch that does nothing |
| Answer's author | Hear replies to my answer, or stop them | Another person's choice or email |
| Host | Hear new answers; follow only chosen discussions | Every reply by default |
| Visitor (entered, took no part) | Optionally start hearing about a question | A claim that they already follow it |

Someone waiting for approval or banned does not reach these screens. An anonymous participant has the same choices. With no identity at all, the rows are not shown.

## 2. Object model

| Object | What it is | Cardinality | Lives on |
|---|---|---|---|
| **Level** | How much I hear about a question | One per person per question | My record on the question (`{uid}--{questionId}`) |
| **Follow / Mute** | Whether I hear replies to one answer | One per person per answer | My record on the answer (`{uid}--{answerId}`) |
| **Channel** | How it reaches me: in the app, push, email | Three switches per question or space, capped by my own general settings | The same record; general ones on `notificationSettings/{uid}` |

Statement tree: question = `StatementType.question`; answer = `StatementType.option` under a question; reply = `StatementType.statement` under an answer.

Rule of thumb: **the level decides what, the channel decides how.** Neither changes the other, with one exception: choosing Everything, Normal or Follow turns in-app on if it was off, and push on if this browser already allows it. Otherwise the choice would do nothing.

### Who wins (for one reply under an answer)

1. "Pause all notifications", or a person's general "Off": nothing.
2. Question on **Quiet**: nothing, including replies to my own answers and to answers I follow.
3. Answer on **Mute**: nothing from it, even when the question is on Everything.
4. Question on **Everything**: I hear it.
5. Question on **Normal**: I hear it if I wrote the answer, replied there or chose to follow it.

Levels apply to the question they are set on, not to follow-up questions under it.

### Question states

| State | Stored | Who starts here |
|---|---|---|
| Not chosen | No record, or `notifyNotChosen: true` on one that coming in created | Visitors and most space members |
| Normal | A record, with nothing set | Hosts, the question's author |
| Everything | `notifyOnAllReplies: true` | Only by choice |
| Quiet | `notificationFrequency: NONE` | Only by choice |

"Not chosen" is not a fourth level. It is the honest picture of "I hear nothing about new answers here, only replies where I took part". No level is marked, and choosing one creates the record.

A question that stands alone, or has its own access setting, gets a member record when someone comes in. That record carries `notifyNotChosen`, so it counts as not chosen (Tal, 2026-12-17). Any choice removes the mark, "how often" in My subscriptions included. Hosts ignore it. Records from before this rule stay on Normal.

### Answer states: what the control shows, and why

The first matching line wins.

| # | Situation | State line | Action offered |
|---|---|---|---|
| 1 | Question is Quiet | Muted: this question is on Quiet | Opens the question's panel |
| 2 | I muted this answer | Muted | Follow this answer |
| 3 | My answer, and "Replies to my answers" is off | Muted: replies to your answers are off | Opens the question's panel |
| 4 | My answer | Following: this is your answer | Mute this answer |
| 5 | I replied, or pressed Follow | Following: you replied here or chose to follow | Mute this answer |
| 6 | Question is on Everything | Following: this question is on Everything | Mute this answer |
| 7 | None of these | Not following | Follow this answer |

With Everything on, line 3 does not apply: Everything includes replies to my answers. Lines 4 and 5 also cover a question on Everything. Replying and pressing Follow store the same record, so line 5 names both instead of guessing.

**Undo:** press the same row again. Mute stays after a new reply of mine; only I turn it off.

## 3. Labels

New keys go in all 7 language files (en, he, ar, de, es, fa, nl). Hebrew uses nouns and infinitives, so it is gender-neutral. `Everything` and `Normal` already exist for other meanings (map view, accessibility), hence separate keys.

| Concept | EN | HE | i18n key | Field / code | Retire here |
|---|---|---|---|---|---|
| Menu row and panel (question, space) | Notifications | התראות | `Notifications` (exists) | `NotificationSettingsButton` | "Notification settings" as a second title inside the panel |
| Level, section title | What to notify me about | על מה לקבל התראות | exists | `QuestionNotifyLevel` (new) | |
| Level 1 | Everything | הכול | `notify.level.everything` | `notifyOnAllReplies: true` | All, Instant |
| Its description | New answers and every reply | תשובות חדשות וכל תגובה | `notify.level.everythingDesc` | | |
| Level 2 | Normal | רגיל | `notify.level.normal` | neither field set | Default |
| Its description | New answers, and replies where you take part | תשובות חדשות, ותגובות בדיונים שיש לך חלק בהם | `notify.level.normalDesc` | | |
| Level 3 | Quiet | שקט | `notify.level.quiet` | `notificationFrequency: NONE` | Mute, Off (for a question) |
| Its description | Nothing from this question | שום התראה מהשאלה הזו | `notify.level.quietDesc` | | |
| Not chosen | You don't hear about new answers here yet. Choose what to get. | עדיין לא מגיעות אליך התראות על תשובות חדשות כאן. אפשר לבחור מה לקבל. | `notify.level.none` | no record | |
| Tick under Normal | New answers to this question | תשובות חדשות לשאלה הזו | exists | `notifyOnNewAnswers` | |
| Tick under Normal | Replies to my answers | תגובות לתשובות שלי | exists | `notifyOnReplies` | |
| Channels, section title | How to notify me | איך לקבל התראות | exists | `getInAppNotification`, `getPushNotification`, `getEmailNotification` | Channels |
| Follow | Follow this answer | לעקוב אחרי התשובה | `notify.answer.follow` | record on the answer | Subscribe |
| Mute | Mute this answer | להשתיק את התשובה | `notify.answer.mute` | `NONE` on that record | Unfollow, Off |
| State | Following | במעקב | `notify.answer.following` | | Subscribed |
| State | Not following | לא במעקב | `notify.answer.notFollowing` | | |
| State | Muted | מושתקת | `notify.answer.muted` | | |
| Reason: author | this is your answer | זו תשובה שלך | `notify.answer.whyAuthor` | | |
| Reason: took part or chose | you replied here or chose to follow | הגבת כאן או בחרת לעקוב | `notify.answer.whyTookPart` | | |
| Reason: Everything | this question is on Everything | השאלה על "הכול" | `notify.answer.whyEverything` | | |
| Reason: Quiet | this question is on Quiet | השאלה על "שקט" | `notify.answer.whyQuiet` | | |
| Reason: tick off | replies to your answers are off | התגובות לתשובות שלך כבויות | `notify.answer.whyRepliesOff` | | |
| After a first reply | You now follow this answer | התשובה הזו נוספה למעקב שלך | `notify.answer.nowFollowing` | | |
| Channel blocked by general settings | Off in your general settings | כבוי בהגדרות הכלליות שלך | `notify.channel.offGenerally` | `defaultChannels` | |
| No channel on | No channel is on, so nothing will arrive | כל הערוצים כבויים, ולכן לא יגיעו התראות | `notify.channel.allOff` | | |
| Space scope line | For this space only. Each question has its own choice. | למרחב הזה בלבד. לכל שאלה יש בחירה משלה. | `notify.space.scope` | | |

**Follow Me** is a different feature, and its code (`followMe`, `FollowMeToast`) stays. Only its menu text should change (question 2): "Bring everyone to my screen" / "להביא את כולם למסך שלי", and "Stop bringing everyone" / "להפסיק להביא את כולם". Rule for the future: the word Follow always names its object ("this answer") and never stands alone.

**Quiet hours** (שעות שקט), in the general settings, is a time range and keeps its name.

## 4. Hierarchy (every role, the same)

```
0 Home
1   Space
2     Menu → Notifications: channels for this space only
1   Question
2     Menu → Notifications
3       What to notify me about: Everything / Normal / Quiet
3         Under Normal: the two ticks
3       How to notify me: in the app / push / email
2     Answer
3       Menu → Follow this answer / Mute this answer (acts at once)
1   Me
2     Notifications: general settings (pause, channels, how often, quiet hours)
2     Subscriptions: spaces and top-level questions
```

A host sees the same rows. They are personal choices, so they never go in the Host panel.

## 5. Navigation model

- **Question choice: one home**, the Notifications row in the question's header menu. The row shows the current level beside its name, as the Language row shows the language, so the state is visible without opening it. The panel opens in place.
- **Row position:** directly after Share. Today it comes after the host tools, at the end of a long list.
- **Answer choice: one home**, the header menu of the answer's screen, in the same position. It replaces the Notifications row there; an answer no longer has a channel panel. The row is the switch: one press changes it, and the state line shows why.
- **Shortcut:** the same row in the ⋯ menu of an answer card, only where that menu already exists (author and hosts). Visitors' cards get no new menu.
- **After my first reply** under an answer: one line, "You now follow this answer", with Mute this answer. Not shown again for that answer, nor when the question is on Quiet or the answer is muted.
- **Inbox:** no controls on its rows. A notice opens the question or answer, where the menu has the choice.
- **My subscriptions** stays a list of spaces and top-level questions with "how often". It writes the same field as Quiet, so the option now called Mute (shown in English in the Hebrew app: `Mute` has no translation) is shown as Quiet on a question and Off (`Off`, כבוי) on a space. Both places then always agree.
- **Space:** no levels. Its record covers only what is added directly to the space, such as new questions, and does not reach answers inside them. The panel says so in one line. Silencing everything is "Pause all notifications" in Me.
- **Back:** closing the menu returns to the same place. No new route or deep link.

## 6. What each person sees

| Person | Question | Answer |
|---|---|---|
| Host | Normal | Not following, unless they wrote, replied or followed |
| Author of an answer | Normal after the first-answer prompt, with the ticks they chose | Following: this is your answer |
| Someone who replied | Not chosen, unless they chose a level | Following: you replied here or chose to follow |
| Visitor or space member | Not chosen | Not following |
| Anyone on Everything | Everything | Following: this question is on Everything |
| No push permission | Level works and is saved; only the push switch shows the permission state | Follow works in the app; no permission dialog is raised |

Push permission shows inside "How to notify me", next to push, not above the level as today. It has four states: not asked (offers to allow), blocked (how to unblock), iPhone without the app installed (install), not supported. Existing texts are reused.

## 7. What existing choices become

No data is converted.

| Today | Becomes |
|---|---|
| A question record with nothing set | Normal |
| `notifyOnNewAnswers: false` or `notifyOnReplies: false` | Normal, with that tick off |
| Either tick while on Everything or Quiet | Kept but not used; it returns with Normal |
| `NONE` set in My subscriptions on a question | Quiet |
| `DAILY` or `WEEKLY` | Still "how often"; the level shows as Normal or Everything |
| Channel choices on a question or space | Unchanged |
| Channel choices on an answer | Still respected. All three off shows as Muted; Follow turns in-app on |
| `branchPreferences` | Retired; nothing reads it |

The first-answer prompt keeps its two ticks, with one fix (defect 4): "Not now" with no earlier record saves "New answers" as off. Choosing a level also marks the prompt as answered, so nobody is asked twice.

## 8. Task flows

Participant: hear everything about a question (3 taps)
1. Question: open the menu. The row reads "Notifications · Normal".
2. Press Notifications.
3. Press Everything. Saved at once.

Participant: silence a question (3 taps): the same, with Quiet.

Anyone: mute or follow one answer (2 taps)
1. Answer: open the menu.
2. Press Mute this answer, or Follow this answer. The row changes in place. Press again to undo.

Host: follow one discussion from the list (2 taps)
1. Answer card: open ⋯.
2. Press Follow this answer.

Anyone: stop a discussion from a notice (3 taps)
1. Inbox: press the notice. 2. Answer: open the menu. 3. Press Mute this answer.

## 9. Screen inventory

| Screen | Single job | Empty | Loading | Error | No permission | Done |
|---|---|---|---|---|---|---|
| Question panel | Choose what and how | Not chosen: no level marked, one line of text | Row without a value; never show a guessed level | The level returns to the last saved one, with a message | Push area only; levels always work | Level marked, row value updated |
| Answer row (menu and card) | Follow or mute | Not following | Row disabled until the state is known | Returns to the previous state, with a message | No effect | State line changes in place |
| First-reply line | Say that replying means following | n/a | n/a | Not shown if the reply failed | n/a | Goes away by itself |
| Space panel | Channels for this space | n/a (entering creates the record) | As today | Switch goes back, with a message | Push area only | Saved at once |
| My subscriptions | How often, per space or top-level question | You have no subscriptions yet | As today | Goes back, with a message | n/a | Saved at once |

A channel turned off in the general settings shows disabled, with "Off in your general settings" linking to Me → Notifications.

## 10. Findability

The panel has at most three levels, two ticks and three channels. There is no list of followed answers in this version (question 6).

## 11. What the build must include

- **Type:** add `notifyOnAllReplies` to `StatementSubscriptionSchema`. The database rules already let people change their own record.
- **Server, replies:** read the question record of each person about to be notified, so Quiet covers replies (defect 3), and load the question's followers with `notifyOnAllReplies`. People on Everything use the channels of their question record.
- **Server, ticks:** ignore both while Everything is on.
- **Choosing with no record creates one.** Email off, no email address stored, as in plan step 3.4. A host's follow is stored with role `member`: the step 5 cleanup deletes unused `admin` copies and would otherwise remove it.
- **Order:** run plan step 5 first. Until then hosts still hold old copies on answers, so they would see "Following" on answers they never chose.
- **Tests:** section 2, line by line, for a host, an author, a replier, a visitor and someone on Everything.

## 12. Open questions

| # | Question | Recommendation |
|---|---|---|
| 1 | Should opening a question put a visitor on Normal automatically? | No. Keep "not chosen". Otherwise every visitor starts getting a notice for each new answer |
| 2 | Rename the "Follow Me" menu row? | Yes, in the same release. Without it a host sees two "follow" rows |
| 3 | Tree view lets people reply to a reply. Today only that reply's writer and its followers hear about it. Should Everything, Follow and Mute cover the whole discussion under an answer? | Yes. People think of it as one discussion. It costs one extra lookup per nested reply |
| 4 | Messages in the question's own discussion go to everyone with a record on the question. Does Normal include them? | Yes, as today. Quiet stops them |
| 5 | Should a host's reminder reach someone on Quiet? | No. Quiet means nothing. The host still sees how many were reached |
| 6 | A list of followed and muted answers under Me? | Not now. Add it if people ask where a mute went |
| 7 | The first-answer prompt starts with "New answers" unticked, while Normal includes them | Keep it. The person sees the tick and decides |

**Assumptions.** Everything can be busy on a large question. Above 200 followers, new answers already arrive as one daily push; replies do not. If that proves too much, extend the daily summary to them.

## 13. Handoff to UX

Fixed by this spec: names, the three levels and their order, one home per choice, level above channels, the state and reason on the answer row, row position, no channel panel on an answer, no new route.

Yours to decide (`ux-ui-architect`, then `ui-design-system-architect`): the control type for the levels; how the two ticks sit under Normal; how the state line and action share one row at phone width, in Hebrew and German; the form of the first-reply line; icons, if any, that keep level, mute and Follow Me apart.
