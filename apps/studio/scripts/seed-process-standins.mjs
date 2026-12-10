// Stand-ins for the two reference processes (Hazorea, Korazim) on the SOLO
// emulator suite, so the Studio "Process" screens can be walked through by hand.
//
//   npm run emulators:solo
//   npm run solo -- node apps/studio/scripts/seed-process-standins.mjs
//
// Creates, with the emulator owner token (rules ignored):
//   - a consultant user (systemAdmin, so every real link is allowed), a viewer and a stranger;
//   - the organizations "הזורע (דמה)" and "כורזים (דמה)", the consultant their owner,
//     the viewer a viewer of Hazorea;
//   - OUTSIDE those organizations: one Mass Consensus survey (two questions, a few
//     surveyProgress docs), one Tables registration hosted by the consultant (+ counter),
//     twelve Join sessions, thirteen Sign documents (one `document`, twelve `option`
//     with isDocument), one Class lesson (statementSettings.lessonPlan);
//   - inside Hazorea: one legacy top question with three children and no process document.
//
// Documents are built with the shared-types builder (`createStatementObject`), so they
// look like the apps' own. Every id is fixed, so a second run overwrites rather than
// duplicates. It prints the links to paste into Studio.
import { createRequire } from 'node:module';
import { PROJECT, call, fsGet, fsList, fsSet } from './lib/emulator.mjs';

const require = createRequire(import.meta.url);
const { createStatementObject, defaultStatementSettings, StatementType } = require('@freedi/shared-types');

const AUTH = (process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9119').replace(/^https?:\/\//, '').replace(/^localhost/, '127.0.0.1');
const PASSWORD = 'passw0rd!';
const NOW = Date.now();
const SESSIONS = 12;
const SESSION_TOPICS = ['חינוך', 'תחבורה', 'דיור', 'סביבה', 'בריאות', 'תרבות', 'ביטחון', 'קהילה', 'צעירים', 'ותיקים', 'תעסוקה', 'שירות'];
const SURVEY_ID = 'survey_1760000000000_standin';
const MC_QUESTION_IDS = ['standin-mc-q1', 'standin-mc-q2'];
const TABLES_ID = 'standin-tables-1';
const LESSON_ID = 'standin-class-lesson';
const SIGN_DOC_ID = 'standin-sign-0';
const joinId = (n) => `standin-join-${n}`;
const signOptionId = (n) => `standin-sign-${n}`;

/** Firestore's REST value mapper cannot take `undefined`; builders leave some behind. */
const clean = (value) => JSON.parse(JSON.stringify(value));

async function authCall(path, body) {
	const response = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${path}?key=fake`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ ...body, returnSecureToken: true }),
	});

	return response.json();
}

/** Signs the user up, or in when the address already exists (so a second run reuses it). */
async function ensureUser(email, displayName, extra = {}) {
	let result = await authCall('signUp', { email, password: PASSWORD });
	if (!result.idToken) result = await authCall('signInWithPassword', { email, password: PASSWORD });
	if (!result.idToken) throw new Error(`cannot sign in ${email}: ${JSON.stringify(result)}`);
	const user = { uid: result.localId, idToken: result.idToken, email, displayName };
	await fsSet(`usersV2/${user.uid}`, { uid: user.uid, displayName, email, ...extra });

	return user;
}

async function ensureOrganization(name, consultant, viewer) {
	const existing = (await fsList('organizations', (doc) => doc.name === name))[0];
	let organizationId = existing?.id;
	if (!organizationId) {
		const created = await call('fn_createOrganization', consultant.idToken, {
			name,
			ownerEmail: consultant.email,
			defaultLanguage: 'he',
		});
		organizationId = created.organizationId;
		// A system admin naming themself as owner is made owner at once, with no invitation.
		if (created.inviteLink) {
			await call('fn_acceptOrgInvite', consultant.idToken, {
				token: new URL(created.inviteLink).searchParams.get('token'),
			});
		}
	}
	if (viewer) {
		await fsSet(`organizationMembers/${organizationId}--${viewer.uid}`, {
			memberId: `${organizationId}--${viewer.uid}`,
			organizationId,
			userId: viewer.uid,
			email: viewer.email,
			displayName: viewer.displayName,
			role: 'viewer',
			addedAt: NOW,
			addedBy: consultant.uid,
			lastUpdate: NOW,
		});
	}

	return organizationId;
}

const creatorOf = (user) => ({ uid: user.uid, displayName: user.displayName, email: user.email });

function statement(consultant, params) {
	const built = createStatementObject({
		parentId: 'top',
		creatorId: consultant.uid,
		creator: creatorOf(consultant),
		statementSettings: defaultStatementSettings,
		...params,
	});
	if (!built) throw new Error(`createStatementObject refused ${params.statementId}`);

	return clean(built);
}

async function seedMassConsensus(consultant) {
	const questions = ['מה הכי חשוב לשפר ביישוב?', 'איך נרצה לחיות כאן בעוד עשר שנים?'];
	for (const [index, text] of questions.entries()) {
		// `questionType` lives in `questionSettings` on the statement itself.
		const doc = statement(consultant, {
			statementId: MC_QUESTION_IDS[index],
			statement: text,
			statementType: StatementType.question,
			sourceApp: 'mass-consensus',
		});
		await fsSet(`statements/${MC_QUESTION_IDS[index]}`, { ...doc, questionSettings: { questionType: 'mass-consensus' } });
	}
	await fsSet(`surveys/${SURVEY_ID}`, {
		surveyId: SURVEY_ID,
		title: 'סקר תושבים',
		questionIds: MC_QUESTION_IDS,
		creatorId: consultant.uid,
		createdAt: NOW,
		lastUpdate: NOW,
	});
	// Five people: two finished, two got part-way, one only landed (not counted as a response).
	const progress = [
		{ isCompleted: true, completedQuestionIds: MC_QUESTION_IDS, currentQuestionIndex: 2 },
		{ isCompleted: true, completedQuestionIds: MC_QUESTION_IDS, currentQuestionIndex: 2 },
		{ isCompleted: false, completedQuestionIds: [MC_QUESTION_IDS[0]], currentQuestionIndex: 1 },
		{ isCompleted: false, completedQuestionIds: [], currentQuestionIndex: 1 },
		{ isCompleted: false, completedQuestionIds: [], currentQuestionIndex: 0 },
	];
	for (const [index, row] of progress.entries()) {
		await fsSet(`surveyProgress/standin-progress-${index}`, {
			surveyId: SURVEY_ID,
			userId: `standin-resident-${index}`,
			...row,
			createdAt: NOW,
			lastUpdate: NOW,
		});
	}
}

async function seedTables(consultant) {
	await fsSet(`tableAssignments/${TABLES_ID}`, {
		tableAssignmentId: TABLES_ID,
		hostUid: consultant.uid,
		title: 'הרשמה לשולחנות העגולים',
		mode: 'direct',
		status: 'registrationOpen',
		splitByTopic: true,
		settings: { tableSize: 8, balanceTolerance: 0.2, topicCount: 'several' },
		createdAt: NOW,
		lastUpdate: NOW,
	});
	await fsSet(`tableAssignmentCounters/${TABLES_ID}`, { sessionId: TABLES_ID, registered: 84 });
}

async function seedJoin(consultant) {
	for (let n = 1; n <= SESSIONS; n += 1) {
		await fsSet(
			`statements/${joinId(n)}`,
			statement(consultant, {
				statementId: joinId(n),
				statement: `ערב שולחן ${n}: ${SESSION_TOPICS[n - 1]}`,
				statementType: StatementType.question,
				sourceApp: 'join',
			}),
		);
	}
}

async function seedSign(consultant) {
	await fsSet(
		`statements/${SIGN_DOC_ID}`,
		statement(consultant, {
			statementId: SIGN_DOC_ID,
			statement: 'אמנת הקהילה',
			statementType: StatementType.document,
			sourceApp: 'sign',
		}),
	);
	for (let n = 1; n <= SESSIONS; n += 1) {
		await fsSet(`statements/${signOptionId(n)}`, {
			...statement(consultant, {
				statementId: signOptionId(n),
				statement: `אמנת שולחן ${n}: ${SESSION_TOPICS[n - 1]}`,
				statementType: StatementType.option,
				sourceApp: 'sign',
			}),
			isDocument: true,
		});
	}
}

async function seedClass(consultant) {
	await fsSet(`statements/${LESSON_ID}`, {
		...statement(consultant, {
			statementId: LESSON_ID,
			statement: 'שיעור אזרחות: הכללים שלנו',
			statementType: StatementType.question,
		}),
		statementSettings: { ...defaultStatementSettings, lessonPlan: { steps: [] } },
	});
}

/** An old-style top question with three children and NO process document (the legacy redirect target). */
async function ensureLegacy(consultant, organizationId) {
	const title = 'שאלה ישנה (בלי תהליך)';
	const existing = (await fsList('statements', (doc) => doc.organizationId === organizationId && doc.statement === title))[0];
	if (existing) {
		const children = await fsList('statements', (doc) => doc.parentId === existing.id);

		return { topId: existing.id, activityIds: children.map((c) => c.id) };
	}
	const top = await call('fn_createOrgStatement', consultant.idToken, { organizationId, title, kind: 'topQuestion' });
	const activityIds = [];
	for (const [kind, childTitle] of [['massConsensus', 'רעיונות'], ['join', 'ערב מפגש'], ['question', 'שיחה']]) {
		const child = await call('fn_createOrgStatement', consultant.idToken, {
			organizationId,
			parentId: top.statementId,
			title: childTitle,
			kind,
		});
		activityIds.push(child.statementId);
	}

	return { topId: top.statementId, activityIds };
}

console.info(`Seeding process stand-ins on project ${PROJECT} (auth ${AUTH})`);
const consultant = await ensureUser('consultant.standin@example.com', 'דנה היועצת', { systemAdmin: true });
const viewer = await ensureUser('viewer.standin@example.com', 'ויקי הצופה');
const stranger = await ensureUser('stranger.standin@example.com', 'סטרינג׳ר זר');
const hazoreaId = await ensureOrganization('הזורע (דמה)', consultant, viewer);
const korazimId = await ensureOrganization('כורזים (דמה)', consultant, null);
await seedMassConsensus(consultant);
await seedTables(consultant);
await seedJoin(consultant);
await seedSign(consultant);
await seedClass(consultant);
const legacy = await ensureLegacy(consultant, hazoreaId);
const legacyHasProcessDoc = (await fsGet(`studioProcesses/${hazoreaId}--${legacy.topId}`)) !== null;

const MC = 'https://mc.wizcol.com';
const JOIN = 'https://join.wizcol.com';
const SIGN = 'https://sign.wizcol.com';
const TABLES = 'https://tables.wizcol.com';
const CLASS = 'https://class.wizcol.com';
const lines = (build) => Array.from({ length: SESSIONS }, (_, i) => build(i + 1)).join('\n');

console.info(`
Signed in as (password ${PASSWORD}):
  consultant (owner of both, systemAdmin)  ${consultant.email}
  viewer (Hazorea only)                    ${viewer.email}
  stranger (no organization)               ${stranger.email}

Organizations:
  הזורע (דמה)   ${hazoreaId}
  כורזים (דמה)  ${korazimId}

Studio:  /orgs/${korazimId}   /orgs/${hazoreaId}

--- Paste into a stage (Mass Consensus survey, 2 questions, 5 progress docs)
${MC}/s/${SURVEY_ID}

--- Tables registration (host link)
${TABLES}/host/sessions/${TABLES_ID}

--- Twelve Join sessions (one paste)
${lines((n) => `${JOIN}/q/${joinId(n)}`)}

--- Thirteen Sign documents: the twelve option documents (one paste)
${lines((n) => `${SIGN}/doc/${signOptionId(n)}`)}
--- and the one document statement
${SIGN}/doc/${SIGN_DOC_ID}

--- Class lesson
${CLASS}/t/${LESSON_ID}

--- Legacy URL (organization top question with three children${legacyHasProcessDoc ? ', but a process document exists now' : ', no process document'})
/orgs/${hazoreaId}/questions/${legacy.topId}
/orgs/${hazoreaId}/questions/${legacy.topId}?activity=${legacy.activityIds[0]}
`);
