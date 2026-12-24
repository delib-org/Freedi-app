---
name: demo-scenario
description: Start (or restart) the local demo scenario for Class and Studio - its own emulators on the demo ports, Tal created as system admin, a stand-in admin and a teacher with a full Class library, and both apps running against them. Use whenever Tal asks to "start a demo", "restart the demo", "simulate a teacher / sysadmin", "run class and studio with data", or wants to see Class or Studio as a given role.
---

# Demo scenario (Class + Studio)

Everything runs on local emulators only. Nothing touches production.

## Ports

| what | port |
|---|---|
| auth / firestore / functions | 9109 / 8091 / 5011 |
| storage / database | 9209 / 9010 |
| emulator UI | http://127.0.0.1:5012 |
| hub / logging / firestore websocket | 4600 / 4700 / 9160 |
| Class | http://localhost:3017 |
| Studio | http://localhost:3008 |

The config is `firebase.demo.json` (the alt ports plus a free hub, so it can run beside the
default and solo suites).

## Steps

1. **Check what is already running.** `lsof -nP -iTCP -sTCP:LISTEN | grep -E ':(9109|8091|5011|3017|3008) '`.
   If the demo emulators are already up from this session, skip step 2. Do not stop servers
   you did not start; if 3017 or 3008 is taken by someone else's process, tell Tal and ask.
2. **Start the emulators** in the background: `npm run demo:emulators` (builds `functions/`
   first, so the callables load). Wait until its output says `All emulators ready`, then
   confirm the functions loaded: a POST to
   `http://localhost:5011/freedi-test/me-west1/classStartLesson` must answer
   `UNAUTHENTICATED`, not "Function ... does not exist".
3. **Seed**: `npm run demo:seed`. It creates, every time:
   - **Tal as system admin**: name and email come from `git config user.name/user.email`
     (never write them into the repo). The account has a Google provider, so in either app
     the emulator's "Continue with Google" popup lists Tal; picking it signs in as
     the same uid with `usersV2/{uid}.systemAdmin: true`.
   - `sysadmin-demo`: a stand-in system admin.
   - `teacher-demo`: a teacher with 3 classes, lesson plans, lessons in every state and an
     archive (via `apps/join-class/scripts/seed-teacher-home.mjs`).
   It prints the uids as JSON at the end.
4. **Start the apps** in the background: `npm run demo:class` and `npm run demo:studio`.
   Shell variables override each app's `.env.development.local`, which points at the solo
   ports, so these scripts are the only right way to start them for the demo.
5. **Report** the two URLs, the uids, and that Tal signs in with "Continue with Google" →
   picks their own name.

## Showing a role without the popup

To screenshot or drive a role (e.g. `teacher-demo`), mint a custom token with
firebase-admin (`FIREBASE_AUTH_EMULATOR_HOST=localhost:9109`) and sign the page in through
the app's own auth instance:

- Class: `apps/join-class/scripts/e2e-auth.mjs` `signInTeacher(page, base, uid)`;
  `apps/join-class/scripts/shots-teacher-home.mjs` screenshots the teacher screens
  (`JOIN_CLASS_URL=http://localhost:3017 FIRESTORE_EMULATOR_HOST=localhost:8091 FIREBASE_AUTH_EMULATOR_HOST=localhost:9109`).
- Studio: in the page,
  `import('/node_modules/.vite/deps/firebase_auth.js')` and `import('/src/firebase.ts')`,
  then `signInWithCustomToken(auth, token)`.

## Notes

- Data lives only while the demo emulators run; a restart means seeding again (the seed is
  safe to run twice).
- `systemAdmin` can never be set from the browser (firestore.rules refuses it); only the
  Admin SDK or the emulator UI can set it.
