# Studio: Schools (was "Agora classrooms") — IA spec

Status: implemented
Date: 2026-12-27
Supersedes: in `studio-teacher-approval.md`, the names "Agora classrooms" / "My Agora classrooms", the `/agora` and `/admin/agora` routes, and the teacher and coordinator **activity** overviews. The approval flow there is unchanged.

## 1. Why

Class uses the same schools, teachers, classes and access requests as Agora, but every number on these screens came only from finished Agora games. For a teacher who uses only Class they were always empty. Studio keeps what both apps share and drops the rest.

## 2. Who sees what

| Role | Menu item | Route | Holds |
|---|---|---|---|
| System admin | Schools / בתי ספר | /admin/schools | every school: open one, its teachers, coordinators, invitations, classes |
| Regional coordinator | My schools / בתי הספר שלי | /schools | one school at a time: its teachers, its classes, the sign-up link |
| Teacher | My classes / הכיתות שלי | /schools | names of their classes, and "Open in Class" |
| Coordinator who also teaches | My schools + My classes | /schools, /schools/mine | both |

Access requests / בקשות גישה: `/admin/schools/requests`, `/schools/requests`.

"Class" is not used as the area's name: in Hebrew "כיתה" is one class, and Class is also the app.

## 3. Rules

1. No Agora game numbers in Studio: no activity, endings, looks, trends, scores, lesson tables, student counts, student list, student pages or class codes (the roster code only Agora students use). They stay in the Agora app. No data was deleted.
2. A teacher's class names are not links: there is nothing more to see in Studio. The one action is "Open in Class".
3. Old addresses redirect, query included (`legacyAgoraPath.ts`): emails already sent and the Agora app's menu use them. A student page goes to the list.
4. On an inner page (a school, a class, a teacher) the area's menu item stays highlighted; on a request, "Access requests" is.
5. Code and wire names keep `agora*` (`agoraSchools`, `agoraTeacherConsole`): renaming stored data is out of scope.
