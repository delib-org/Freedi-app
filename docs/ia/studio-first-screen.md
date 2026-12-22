# Studio: sign-in and the first screens — IA spec

Status: implemented
Date: 2026-12-22 (Trello fSZJBWfX)
Supersedes: nothing. It adds to `studio-process.md`: the words, the objects and the routes are that spec's. Admin and Agora screens are out of scope.

## 1. The questions each screen answers, in order

| Screen | Route | 1 | 2 | 3 |
|---|---|---|---|---|
| Sign-in | any, signed out | What is this? | Is it for me? | How do I get in? |
| Sign-in from an invitation | /invite, signed out | Why am I here? (to accept the invitation) | With which account? | — |
| Processes, empty, manager | /orgs/:orgId | What is a process? | What do I do first? | What does "Start with AI" do? |
| Processes, empty, viewer | /orgs/:orgId | What is a process? | Why is there nothing here? | — |
| Processes, with items | /orgs/:orgId | Which process do I open? | What is a process? (on request) | — |
| Organizations | /orgs | Which organization do I open, and what is inside? | — | — |
| Personal | /personal | Whose events are these, and what is an event? | — | — |

## 2. One explanation of a process, used everywhere

- **Sentence**: "A process has one goal, and stages that lead to it. Each stage has activities, like a survey or a live session." / "לכל תהליך יש מטרה אחת, ושלבים שמובילים אליה. בכל שלב יש פעילויות, כמו סקר או מפגש חי."
- **Picture** (`ProcessPicture`): one example. Two columns, stages and activities, on the rail of the process screen, ending at the goal's flag. Its words are existing labels: Collect · Crowd survey, Converge · Live session, Decide · Document. It is marked "For example", so nobody takes it for their own process.
- The picture is not pressable and does not look it.

## 3. Rules

1. The way in stays first: on sign-in the button is above the picture.
2. An invitation has one task. The invitation line leads, then which account to use; no picture.
3. An empty list shows the explanation open. A list with items shows one line, and the explanation behind "What is a process?" ("מה זה תהליך?"), closed.
4. The explanation is never shown over an error or while loading.
5. The organization card shows the name and the role. It has **no count**: `organization.questionCount` goes up for each process created or linked, and does not go down when a process the organization owns is archived. Under the word "processes" it would disagree with the list one tap away. A count can come back when the server keeps it right.

## 4. Labels added

| EN (key) | HE |
|---|---|
| Plan a participation process and lead it, stage by stage. | מתכננים תהליך השתתפות ומובילים אותו, שלב אחר שלב. |
| For people who lead a community or an organization. | למי שמובילים קהילה או ארגון. |
| Use the email address the invitation was sent to. | היכנסו עם כתובת המייל שאליה נשלחה ההזמנה. |
| What is a process? | מה זה תהליך? |
| Choose a process to see its stages. | בחרו תהליך כדי לראות את השלבים שלו. |
| AI suggests the stages, and you decide. | ה־AI מציע שלבים, ואתם מחליטים. |
| Choose an organization to see its processes. | בחרו ארגון כדי לראות את התהליכים שלו. |
| Your own events, outside any organization. Each event keeps its activities in one place. | האירועים שלכם, שאינם שייכים לארגון. כל אירוע מרכז את הפעילויות שלו במקום אחד. |

Retired: "Create, manage and run your events." (Studio's main object is the process), and "{{count}} questions" on the organization card.
