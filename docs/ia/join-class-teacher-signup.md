# Class: Teacher sign-up — IA spec

Status: implemented (2026-12-16)
Date: 2026-12-16
Extends: `docs/ia/studio-teacher-approval.md` (approval rules, Studio side: unchanged). Replaces its Agora form as the target of new links.

Fixed by Tal: route `/teach/request?school=<id>`; callable `agoraRequestAccess`; teacher role only; approved people go to `/t`; `/t` claims email invitations silently; old Agora links keep working; emails name Class; coordinator emails link to Studio.

## 1. Audiences
| Audience | One-line goal | Must never see |
|---|---|---|
| Applicant (Google account) | Ask to teach at a school; see where the request stands | Other requests, a list of schools, a role choice |
| Approved teacher opening a link of another school | Ask for that school too | A dead end, or a silent jump home |
| Invited teacher (email invitation) | Sign in and be in | The form |

## 2. Object model
No new objects, no Statement mapping (as in the approval spec).
- **Access request** (`agoraAccessRequests`): person × role × school. `pending` → `approved` / `declined` / `withdrawn`. One pending per person, role and school.
- **Approval** is per person; **attachment** is per school (`agoraSchools.teacherMap[uid]`). The screen asks about *this school*, not about approval in general.
- **Invitation** (`agoraTeacherInvites`): claimed on the server by the `status` action, only with a verified Google email.

### What the client can know
| Question | Source | Limit |
|---|---|---|
| Approved anywhere? | status `approved`, `isAdmin` | Does not say at which school |
| My request for this school | status `requests[]` where `role === 'teacher'` and `schoolId` matches; newest first | Last 10 rows. A row stays `approved` after access is removed, so it is not proof of attachment |
| Attached to this school? School name? Open? | **Not in status.** One `get` of `agoraSchools/{id}` (rules already allow it to any signed-in user): `teacherMap[uid]`, `name`, `status` | If this read fails: continue without the name; the server still answers on submit |

## 3. Labels
Keys are new in Class, prefix `access.`, unless marked *exists*. Placeholders are `{{x}}` in Class (`{x}` in Agora). "=" means copied from Agora unchanged.

| Concept | EN | HE | Key |
|---|---|---|---|
| Page title = | Request teacher access | בקשת גישה כמורה | `access.title` |
| Login line when coming from this page | Sign in with Google to request teacher access. | התחברו עם Google כדי לבקש גישה כמורה. | `access.login_line` |
| School (form and pending) = | School: {{school}} | בית ספר: {{school}} | `access.for_school` |
| Who decides, with link = | Your request goes to the regional coordinators of the school in this link. | הבקשה תגיע לרכזים של בית הספר שבקישור. | `access.to_school` |
| Who decides, no link = | Your request goes to the system administrators, who will choose or open the school. | הבקשה תגיע למנהלי המערכת, והם יבחרו או יפתחו את בית הספר. | `access.to_admin` |
| Approved elsewhere | You are already an approved teacher. This request is for this school. | אתם כבר מאושרים כמורים. הבקשה הזו היא לבית הספר הזה. | `access.another_school` |
| Name = | Full name | שם מלא | `access.full_name` |
| School name = | School name | שם בית הספר | `access.school_name` |
| City = | Locality | ישוב | `access.city` |
| Note = | Note (optional) | הערה (לא חובה) | `access.note` |
| Submit = | Send request | שליחת הבקשה | `access.submit` |
| Submitting = | Sending… | שולחים… | `access.submitting` |
| Name missing or under 2 letters = | Please enter your full name. | נא למלא שם מלא. | `access.err_name` |
| School missing = | Please enter the school name. | נא למלא את שם בית הספר. | `access.err_school` |
| City missing = | Please enter the locality. | נא למלא את הישוב. | `access.err_city` |
| Too long = | This text is too long. | הטקסט ארוך מדי. | `access.err_too_long` |
| Unknown or closed school = | The school in this link was not found or is closed. Ask your coordinator for a new link. | בית הספר בקישור לא נמצא או שנסגר. בקשו קישור חדש מהרכז/ת. | `access.err_unknown_school` |
| Way on from it | Request without a link | בקשה בלי קישור | `access.without_link` |
| Weekly limit = | Too many requests this week. Please try again later. | נשלחו יותר מדי בקשות השבוע. נסו שוב מאוחר יותר. | `access.err_limit` |
| Submit failed | We could not send the request. Please try again. | לא הצלחנו לשלוח את הבקשה. נסו שוב. | `access.err_generic` |
| Pending = | Waiting for approval | ממתינה לאישור | `access.pending` |
| Pending text (**changed**) | Your request was sent. Come back to this page to see the answer. Meanwhile you can prepare lesson plans and start lessons without a class. | הבקשה נשלחה. אפשר לחזור לעמוד הזה כדי לראות את התשובה. בינתיים אפשר להכין מערכי שיעור ולהתחיל שיעור בלי כיתה. | `access.pending_text` |
| Withdraw = | Withdraw my request | ביטול הבקשה | `access.withdraw` |
| Confirm = | Withdraw this request? | לבטל את הבקשה? | `access.withdraw_confirm` |
| Yes = | Yes, withdraw | כן, לבטל | `access.withdraw_yes` |
| No = | No, keep it | לא, להשאיר | `access.withdraw_no` |
| Withdraw failed | We could not withdraw it. Please try again. | לא הצלחנו לבטל. נסו שוב. | `access.withdraw_error` |
| Declined = | Declined | לא אושרה | `access.declined` |
| Declined text = | Your request was not approved. You may send a new request. | הבקשה לא אושרה. אפשר לשלוח בקשה חדשה. | `access.declined_text` |
| Reason = | Reason: {{reason}} | הסיבה: {{reason}} | `access.declined_reason` |
| Status failed = | We could not check the status of your request. | לא הצלחנו לבדוק את מצב הבקשה. | `access.status_error` |
| Retry | Try again | נסו שוב | `plan.error.retry` *exists* |
| Back to teacher home | Back to My lesson plans | חזרה אל מערכי השיעור שלי | `teacher.back.to` + `teacher.home.title` *exist* |
| Account / sign out | Signed in as {{name}} / Sign out | מחוברים כ־{{name}} / התנתקות | `teacher.account`, `teacher.signout` *exist* |
| Sign-in page and its errors | Teacher sign-in, … | כניסת מורים, … | `login.*` *exist* |

Not brought over: `access.intro`, `access.cta`, `access.gate_message`, `access.no_school`, `access.role*`, `role.coordinator`, `access.new_request` (the form is already under the decline). All 7 Class locales need the keys; Agora has ar, de, es, nl to copy from but **no fa**: translate it, along with the new and changed strings.

**Product name**: "WizCol Class" in both languages, in Latin letters, as in the page title and the installed app. In Hebrew with a prefix and maqaf: "ב־WizCol Class", "ל־WizCol Class". Never "כיתה" or "קלאס" as the product name.

## 4. Hierarchy
Role: teacher
0 My lesson plans `/t`
1   Request teacher access `/teach/request[?school=]` (one route; the states in §6 are not sub-routes)
Outside the tree: `/login?next=…`

## 5. Navigation model
- **Entries**: Studio's sign-up link; the declined email; the line "not approved yet" (`teacher.lesson.not_approved`) in the "lesson with a class" form on `/t`, which gains a link labelled `access.title` (bare route). Without that last one the page is an orphan inside Class.
- **Signed out**: the existing teacher-route guard sends to `/login?next=<full path with ?school>`, URL-encoded. Cancelled or failed sign-in stays on `/login` with `login.error.failed`. After sign-in the return **replaces** `/login` in history, otherwise the browser's Back bounces off it.
- **Back**: every signed-in state has "Back to My lesson plans" → `/t`, open to any Google account, approved or not. On `/login`, "I have a code" → `/` as today.
- **Wrong Google account**: sign out on this page returns to `/login?next=` with the same path, so the school survives.
- **`/t`**: fires `status` once per sign-in, in the background. No spinner, no message, errors only logged. `/t` never redirects by approval.

## 6. Screen states (first match wins)
| # | State | When | Shows |
|---|---|---|---|
| 1 | Signed out | No Google account (anonymous students included) | `/login`, with `access.login_line` in place of the tagline |
| 2 | Loading | Auth, status and school read in flight | The app's usual loader |
| 3 | Unknown or closed school | `?school` given, and the doc is missing, not `active`, or the id is malformed; or submit answered `not-found` | `err_unknown_school`; "Request without a link" (hidden if approved); back |
| 4 | Already in | With school: `teacherMap[uid]` is true. Without: `approved` or `isAdmin` | Replace → `/t` |
| 5 | Status failed | `status` call failed | `status_error`, retry, back. No form: a second request could be sent blindly |
| 6 | Pending | A pending teacher request **for this school**; without `?school`, any pending teacher request | Chip, school name, text, withdraw → confirm in place. Withdraw failed → its error, request stays |
| 7 | Declined | The newest teacher request for this school (without `?school`: newest of all) is declined | Declined + text + reason if given, **above the form** |
| 8 | Form | Everything else, withdrawn included | School name or the two school fields; who decides; `another_school` line if approved elsewhere; name (prefilled from Google); note |

**Field errors** appear under their field after the first submit attempt; typed text is always kept.
**Submit answers**: success → re-read status → 6. `not-found` → 3. `already-exists` (attached here) and `failed-precondition` (no link, already approved) → `/t`. `resource-exhausted` → `err_limit`. Anything else → `err_generic`.
**Withdraw answered `failed-precondition`** (decided meanwhile) → re-read status.

**Attached to another school, not this one: yes, can apply.** `approved` alone never hides the form when `?school` is present. A pending or declined request for school A never shows on school B's link. System admins see the form too, unless attached. If the school read failed, an attached teacher may see the form once; submitting answers `already-exists` → `/t`.

## 7. Task flows
Apply with a link (3 steps): 1. link → Google sign-in 2. check name → "Send request" 3. "Waiting for approval".
Apply without a link (3 steps): as above, plus school name and city in step 2.
Invited by email (2 steps): 1. email → `/login?next=/t` → Google, same address 2. `/t`; attached in the background.
Declined, ask again (2 steps): 1. email link → reason + form 2. "Send request".

## 8. Emails
Only copy and links change. Hebrew first, then English, as today. `X` = school name.
| Email | Subject HE · EN | Body change | Link |
|---|---|---|---|
| Invitation | הוזמנת ללמד בX ב־WizCol Class · You're invited to teach in X on WizCol Class | "באגורה" → "ב־WizCol Class"; "לאגורה" → "ל־WizCol Class"; "Agora" → "WizCol Class" | `/t`: "להתחברות ל־WizCol Class" / "Sign in to WizCol Class" |
| Added | צורפת לX ב־WizCol Class · You were added to X on WizCol Class | same | `/t`: "לכניסה ל־WizCol Class" / "Open WizCol Class" |
| Approved, teacher | אושרה הגישה שלך ל־WizCol Class · Your WizCol Class access was approved | same | `/t`: as "Added" |
| Declined, teacher | בקשת הגישה שלך ל־WizCol Class · Your WizCol Class access request | same | `/teach/request?school=<id>` (bare if none): "לבקשה חדשה" / "New request" |
| Approved, coordinator | as teacher | same | Studio `/agora`, label unchanged ("כיתות האגורה שלי" is that page's name) |
| Declined, coordinator | as teacher | same | Studio `/agora` (today: Agora `/teach`): "ל־WizCol Studio" / "Open WizCol Studio" |
| New request, to coordinators | בקשת גישה חדשה ב־WizCol Class · New WizCol Class access request | unchanged | Studio request page, unchanged |

## 9. Assumptions and open questions
- A1. **Emails may not arrive.** Decision emails and the approver's view take the address from `usersV2`, which only the main app writes. Someone who signed in only to Class (or Agora) gets no decision email, and the coordinator sees no address. Hence "come back to this page" rather than a promised email. Fix separately: fall back to the Firebase Auth record on the server.
- A2. A coordinator applies through Agora's bare form (`/#!/teach/request`), which stays. Class shows no coordinator requests.
- A3. Studio texts that say "sign in to Agora" are outside this spec, but will contradict the new emails.
- A4. **Old links look broken already.** Agora routes by hash (`/#!/…`), but Studio's link and the decision emails use plain paths (`/teach/request?school=`, `/teach`). By reading the code (not tried live), these open Agora's home, not the form. "Old links keep working" needs a small path → hash redirect in Agora that keeps `?school`.
- Findability: no lists here.

## 10. Handoff to UX
Fixed: the labels, the state order in §6, back paths, withdraw confirmed in place, decline above the form.
Yours: layout, loader, how the chip and the prefilled school look, where account and sign-out sit, focus after submit, how state changes are announced.
