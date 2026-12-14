// E2E of the impact estimate on Class proposals (docs/ia/join-class-impact-estimate.md).
// Real callables, the real trigger and REAL model calls (functions/.env): one run
// makes about seven. Four phones at one table and the teacher's console.
//
// Setup (the worktree's own suite; repo root, then apps/join-class):
//   npm run emulators:solo
//   npx vite --port 3037 --strictPort        (.env.development.local holds the solo ports)
//   JOIN_CLASS_URL=http://localhost:3037 E2E_FUNCTIONS_PORT=5021 \
//     bash ../../scripts/solo.sh node scripts/e2e-impact-estimate.mjs [phase ...]
//
// Phases, in order (no arguments = all): seed off settings before model pages
// hypothesis edit classmates teacher. Each phase reads what the earlier ones left
// in Firestore, so one phase can be run again alone (E2E_LESSON=<id> names the lesson).
// Screenshots: E2E_SHOTS (default ./e2e-shots).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

import { BASE_URL, FIRESTORE_PORT, FUNCTIONS_PORT } from './e2e-env.mjs';
import {
	COST_OF_LIVING_PACK,
	admin,
	seedWritingLesson,
	signInAs,
	studentPath,
	teacherPath,
	until,
} from './lib/impactEstimateKit.mjs';

const MAIN_ID = process.env.E2E_LESSON ?? 'ie-e2e';
const SHOTS = process.env.E2E_SHOTS ?? join(process.cwd(), 'e2e-shots');
const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1280, height: 900 };
const TIMEOUT = 20000;
/** The model may take a while: classify 8 s, hypothesis 20 s, plus the emulator's trigger queue. */
const ESTIMATE_TIMEOUT = 90000;
const TEXT = {
	off: 'לבנות יותר דירות',
	model: 'לקנות מוצרים לא ממותגים',
	modelEdited: 'לקנות בסופר מוצרים של המותג הפרטי במקום מותגים יקרים',
	hypothesis: 'לבטל את המע״מ על מזון',
};
const MODEL_SENTENCE = 'חוסך כ־100 עד 705 ₪ בחודש למשפחה.';
const ALL_PHASES = [
	'seed',
	'off',
	'settings',
	'before',
	'model',
	'pages',
	'hypothesis',
	'edit',
	'classmates',
	'teacher',
];
const phases = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ALL_PHASES;

mkdirSync(SHOTS, { recursive: true });
const { db } = admin();
const tableId = `${MAIN_ID}--1`;
const uidOf = (n) => `seed-student-${MAIN_ID}-0${n}`;
const teacherUid = `seed-teacher-${MAIN_ID}`;
const tid = (id) => `[data-testid=${id}]`;
const estimateDoc = async (proposalId) =>
	(await db.doc(`impactEstimates/${proposalId}`).get()).data();
const tableDoc = async () => (await db.doc(`classTables/${tableId}`).get()).data();
const mainDoc = async () => (await db.doc(`statements/${MAIN_ID}`).get()).data();
const challengeId = async () =>
	(await db.collection('statements').where('parentId', '==', MAIN_ID).get()).docs
		.map((d) => d.data())
		.find((s) => s.statementSettings?.classRole === 'challenge').statementId;
async function proposalOf(uid) {
	const parentId = await challengeId();
	const snap = await db.collection('statements').where('parentId', '==', parentId).get();

	return snap.docs.map((d) => d.data()).find((s) => s.creatorId === uid);
}

let failures = 0;
const timings = [];
function check(label, ok, detail = '') {
	console.info(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
	if (!ok) failures += 1;
}

// The installed Chrome, headless: the Playwright build of this checkout may not be downloaded.
const browser = await chromium.launch({ channel: 'chrome', headless: process.env.HEADED !== '1' });
const consoleErrors = [];
const wrongPorts = [];
const seenPorts = new Set();
const open = [];

async function openPage(name, uid, path, viewport) {
	const context = await browser.newContext({ viewport, locale: 'he-IL', hasTouch: viewport === PHONE });
	const page = await context.newPage();
	page.on('pageerror', (e) => consoleErrors.push(`${name}: pageerror ${e.message}`));
	page.on('console', (msg) => {
		if (msg.type() === 'error' || /permission|insufficient/i.test(msg.text())) {
			consoleErrors.push(`${name}: ${msg.text().slice(0, 300)}`);
		}
	});
	page.on('request', (req) => {
		const port = /^https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)\//.exec(req.url())?.[1];
		if (!port) return;
		seenPorts.add(port);
		if (['8081', '5001', '9099'].includes(port)) wrongPorts.push(`${name}: ${req.url().slice(0, 80)}`);
	});
	await signInAs(page, uid, path);
	open.push(context);

	return page;
}
const openStudent = (n) => openPage(`student${n}`, uidOf(n), studentPath(MAIN_ID), PHONE);
const openTeacher = (path = teacherPath(MAIN_ID)) => openPage('teacher', teacherUid, path, DESKTOP);

async function shot(page, name, target) {
	await page.waitForTimeout(350);
	// `target`: a part inside a scrolling panel, shown as the screen has it.
	if (target) await target.scrollIntoViewIfNeeded();
	await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: !target });
}

/** No sideways scroll, nothing wider than the screen, no em or en dash in what is shown. */
async function checkLayout(page, label, scope = 'body') {
	const report = await page.evaluate((selector) => {
		const root = document.querySelector(selector) ?? document.body;
		const wide = [...root.querySelectorAll('*')]
			.filter((el) => {
				const r = el.getBoundingClientRect();

				// the accessibility widget keeps its closed panel off screen on purpose
				if (el.closest('[class*=a11y-widget], .visually-hidden')) return false;

				return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
			})
			.map((el) => el.className || el.tagName)
			.slice(0, 5);

		return {
			sideways: document.documentElement.scrollWidth > window.innerWidth,
			wide,
			text: root.innerText,
			dir: getComputedStyle(root).direction,
		};
	}, scope);
	check(`${label}: no sideways scroll at ${page.viewportSize().width}px`, !report.sideways);
	check(`${label}: nothing runs off the screen`, report.wide.length === 0, report.wide.join(' | '));
	check(`${label}: right to left`, report.dir === 'rtl', report.dir);
	const dash = /[–—]/.exec(report.text);
	check(
		`${label}: no em dash or en dash`,
		!dash,
		dash ? report.text.slice(Math.max(0, dash.index - 30), dash.index + 30) : '',
	);

	return report.text;
}

/** Take the pen and send `text`; returns the proposal and the seconds until the estimate settled. */
async function claimAndSend(page, uid, text) {
	await page.locator(tid('pen-claim')).first().click({ timeout: TIMEOUT });
	await page.locator(tid('proposal-box')).fill(text, { timeout: TIMEOUT });
	const sentAt = Date.now();
	await page.locator(tid('proposal-send')).click();
	const proposal = await until(() => proposalOf(uid), `proposal of ${uid}`);

	return { proposal, sentAt };
}

async function waitForLine(page, sentAt, label) {
	await page.locator(tid('estimate-line')).first().waitFor({ timeout: ESTIMATE_TIMEOUT });
	const seconds = (Date.now() - sentAt) / 1000;
	timings.push(`${label}: ${seconds.toFixed(1)} s from send to line`);

	return seconds;
}

// ---- phases ---------------------------------------------------------------------

async function phaseSeed() {
	const lesson = await seedWritingLesson({ mainId: MAIN_ID, students: 4 });
	check('seed: four students at one table, at write', lesson.students.length === 4);
}

/** h. Feature off: a sent proposal gets no estimate document and no line. */
async function phaseOff() {
	const page = await openStudent(4);
	const { proposal } = await claimAndSend(page, uidOf(4), TEXT.off);
	await page.locator(tid('pen-status')).waitFor({ timeout: TIMEOUT });
	await page.waitForTimeout(6000);
	check('off: no impactEstimates document', (await estimateDoc(proposal.statementId)) === undefined);
	const all = await db.collection('impactEstimates').where('mainId', '==', MAIN_ID).get();
	check('off: no estimate in the lesson at all', all.size === 0, `${all.size}`);
	check('off: no line on the author screen', (await page.locator(tid('estimate-line')).count()) === 0);
	check('off: no estimate element in the DOM', (await page.locator('[class*=estimate]').count()) === 0);
	await shot(page, 'h-feature-off-sent-no-line');
}

/** f (first half). The teacher turns the feature on in the console's settings. */
async function phaseSettings() {
	const page = await openTeacher();
	await page.locator(tid('console-more')).click({ timeout: TIMEOUT });
	await page.locator('.console__settings-toggle').click({ timeout: TIMEOUT });
	const group = page.locator(tid('estimate-settings'));
	await group.waitFor({ timeout: TIMEOUT });
	const on = page.locator(tid('estimate-settings-on'));
	const pack = page.locator('#estimate-settings-pack');
	const classmates = page.locator(tid('estimate-settings-classmates'));
	check('settings: the group is named', /הערכת השפעה/.test(await group.innerText()));
	check('settings: off by default', !(await on.isChecked()));
	check('settings: pack select disabled while off', await pack.isDisabled());
	check('settings: classmates switch disabled while off', await classmates.isDisabled());
	check('settings: the pack is preselected', (await pack.inputValue()) === COST_OF_LIVING_PACK);
	await shot(page, 'f1-teacher-settings-off', group);
	await on.check();
	await until(async () => (await mainDoc()).statementSettings?.impactEstimate?.enabled === true, 'enabled saved');
	const saved = (await mainDoc()).statementSettings.impactEstimate;
	check(
		'settings: saved on the main statement',
		saved.enabled === true && saved.packId === COST_OF_LIVING_PACK && saved.showToClassmates === false,
		JSON.stringify(saved),
	);
	await until(async () => !(await pack.isDisabled()), 'pack enabled');
	check('settings: children enabled when on', !(await classmates.isDisabled()));
	const text = await checkLayout(page, 'settings', tid('estimate-settings'));
	check('settings: both switch labels and the help', /להציג הערכה לכל הצעה/.test(text) && /כל הכיתה רואה את ההערכות בזמן הדירוג/.test(text));
	await shot(page, 'f2-teacher-settings-on', group);
}

/** a. Before sending: the write screen has no estimate element. */
async function phaseBefore() {
	const page = await openStudent(1);
	await page.locator(tid('pen-claim')).first().waitFor({ timeout: TIMEOUT });
	check('before: pen free, no estimate element', (await page.locator('[class*=estimate]').count()) === 0);
	await shot(page, 'a1-before-pen-free');
	await page.locator(tid('pen-claim')).first().click();
	await page.locator(tid('proposal-box')).fill(TEXT.model, { timeout: TIMEOUT });
	check('before: typing at the pen, no estimate element', (await page.locator('[class*=estimate]').count()) === 0);
	// The polite live region (visually hidden) holds an empty span for the arrival sentence.
	check('before: the live region says nothing of an estimate', (await page.locator(tid('estimate-arrived')).innerText()).trim() === '');
	await checkLayout(page, 'before');
	await shot(page, 'a2-before-typing');
	// leave the pen for the next phase
	await page.locator(tid('pen-pass')).click();
	await until(async () => !(await tableDoc()).writerUid, 'pen back');
	await db.doc(`classTables/${tableId}`).update({ writtenUids: (await tableDoc()).writtenUids.filter((u) => u !== uidOf(1)) });
}

/** b. A model estimate: one line, the chip, the prototype's numbers, "why?". */
async function phaseModel() {
	const page = await openStudent(1);
	const { proposal, sentAt } = await claimAndSend(page, uidOf(1), TEXT.model);
	await waitForLine(page, sentAt, 'model');
	const line = page.locator(tid('estimate-line'));
	const text = (await line.innerText()).replace(/\s+/g, ' ');
	check('model: one line', (await line.count()) === 1);
	check('model: chip "לפי המודל"', (await line.locator('.estimate-kind').innerText()).trim() === 'לפי המודל');
	check('model: the prototype sentence', text.includes(MODEL_SENTENCE), text);
	check('model: the link "למה?"', (await line.locator(tid('estimate-why')).innerText()).trim() === 'למה?');
	const stored = await estimateDoc(proposal.statementId);
	check('model: stored ready, kind model, card private', stored.status === 'ready' && stored.kind === 'model' && stored.cardId === 'private', `${stored.status} ${stored.kind} ${stored.cardId}`);
	check('model: pack and version recorded', stored.packId === COST_OF_LIVING_PACK && stored.modelVersion === '0.1');
	check('model: each line sentence is at most 80 characters', [stored.linePersonal, stored.lineCollective].every((s) => !s || s.length <= 80), `${stored.linePersonal?.length} ${stored.lineCollective?.length}`);
	await checkLayout(page, 'model line');
	await shot(page, 'b-model-line');
}

/** c. "why?" opens the explanation page, then the model page, and back twice. */
async function phasePages() {
	const page = await openStudent(1);
	const line = page.locator(tid('estimate-line'));
	await line.waitFor({ timeout: TIMEOUT });
	await line.locator(tid('estimate-why')).click();
	await page.waitForURL(/\/estimate\//, { timeout: TIMEOUT });
	await page.locator('[data-testid=estimate-page][data-state=ready]').waitFor({ timeout: TIMEOUT });
	const explained = await checkLayout(page, 'explanation page');
	check('explanation: restatement lead-in', explained.includes('הבנתי שההצעה שלך היא:'));
	check('explanation: the framing sentence', explained.includes('זו הערכה ראשונה, לא תשובה סופית.'));
	check('explanation: three blocks', (await page.locator('h2').count()) >= 5, `${await page.locator('h2').count()} h2`);
	check('explanation: assumption and gaps', explained.includes('ההנחה המרכזית') && explained.includes('מה ההערכה לא לוקחת בחשבון'));
	check('explanation: the range', explained.includes('100 עד 705'));
	console.info(`--- explanation page (model) ---\n${explained}\n---`);
	await shot(page, 'c1-explanation-page');
	await page.getByText('למודל המלא').click();
	await page.waitForURL(/\/model\//, { timeout: TIMEOUT });
	await page.locator(tid('model-param')).first().waitFor({ timeout: TIMEOUT });
	const model = await checkLayout(page, 'model page');
	for (const heading of ['הטענה', 'איך מחשבים', 'המספרים שהמודל משתמש בהם', 'מה המודל לא יודע', 'מקרים מהעבר']) {
		check(`model page: section "${heading}"`, model.includes(heading));
	}
	check('model page: a source and a status on the parameters', model.includes('מקור') && /יש מקור|מקור חלקי|הנחה שלנו|שנוי במחלוקת/.test(model));
	check('model page: no outside links', (await page.locator('a[href^="http"]').count()) === 0);
	console.info(`--- model page ---\n${model}\n---`);
	await shot(page, 'c2-model-page');
	await page.getByText('חזרה להסבר').click();
	await page.waitForURL(/\/estimate\//, { timeout: TIMEOUT });
	await page.locator(tid('estimate-to-model')).waitFor({ timeout: TIMEOUT });
	check('back: the model page returns to the explanation', (await page.getByText('למודל המלא').count()) === 1);
	await shot(page, 'c3-back-on-explanation');
	await page.getByText('חזרה לשיעור').click();
	await page.waitForURL(new RegExp(`/m/${MAIN_ID}$`), { timeout: TIMEOUT });
	await line.waitFor({ timeout: TIMEOUT });
	check('back: the lesson, same step, proposal and line still there', (await page.locator(tid('proposal-box')).inputValue()) === TEXT.model && (await line.count()) === 1);
	const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
	check('back: focus is on the "why?" that was followed', focused === 'estimate-why', String(focused));
	await shot(page, 'c4-back-in-lesson');
	// the browser's own back button does the same
	await line.locator(tid('estimate-why')).click();
	await page.waitForURL(/\/estimate\//, { timeout: TIMEOUT });
	await page.goBack();
	await line.waitFor({ timeout: TIMEOUT });
	check('back: the browser back button returns to the lesson with the line', true);
}

/** d. No card: a hypothesis, its page, and the gap log. */
async function phaseHypothesis() {
	const page = await openStudent(2);
	const { proposal, sentAt } = await claimAndSend(page, uidOf(2), TEXT.hypothesis);
	await waitForLine(page, sentAt, 'hypothesis');
	const line = page.locator(tid('estimate-line'));
	check('hypothesis: chip "השערה"', (await line.locator('.estimate-kind').innerText()).trim() === 'השערה');
	const stored = await estimateDoc(proposal.statementId);
	check('hypothesis: stored ready, kind hypothesis', stored.status === 'ready' && stored.kind === 'hypothesis', `${stored.status} ${stored.kind} card=${stored.cardId}`);
	check('hypothesis: each line sentence is at most 80 characters', [stored.linePersonal, stored.lineCollective].every((s) => !s || s.length <= 80), `${stored.linePersonal?.length} ${stored.lineCollective?.length}`);
	console.info(`--- hypothesis line ---\n${await line.innerText()}\n---`);
	await checkLayout(page, 'hypothesis line');
	await shot(page, 'd1-hypothesis-line');
	await line.locator(tid('estimate-why')).click();
	await page.waitForURL(/\/estimate\//, { timeout: TIMEOUT });
	await page.locator('[data-testid=estimate-page][data-state=ready]').waitFor({ timeout: TIMEOUT });
	const explained = await checkLayout(page, 'hypothesis page');
	check('hypothesis page: says it is an AI hypothesis with no model', explained.includes('זו השערה של בינה מלאכותית. עדיין אין מודל מאחוריה.'));
	check('hypothesis page: no link to a model', (await page.getByText('למודל המלא').count()) === 0);
	console.info(`--- explanation page (hypothesis) ---\n${explained}\n---`);
	await shot(page, 'd2-hypothesis-page');
	const gaps = await db.collection('impactModelGaps').where('mainId', '==', MAIN_ID).get();
	const gap = gaps.docs.map((d) => d.data()).find((g) => g.text === TEXT.hypothesis);
	check('hypothesis: the proposal is in impactModelGaps', gap !== undefined, `${gaps.size} gap documents`);
	check('hypothesis: the gap holds no uid and no name', gap !== undefined && !JSON.stringify(gap).includes(uidOf(2)) && !('authorId' in gap));
	console.info(`gap: ${JSON.stringify({ ...gap, expireAt: undefined })}`);
}

/** g. An edit: the old line goes at once, a new one arrives, the old estimate is in history. */
async function phaseEdit() {
	const page = await openStudent(1);
	const line = page.locator(tid('estimate-line'));
	await line.waitFor({ timeout: TIMEOUT });
	const proposal = await proposalOf(uidOf(1));
	const before = await estimateDoc(proposal.statementId);
	// E2E_EDIT_DRY=1: only type (other words than the sent ones) and stop, with no model call.
	const dry = process.env.E2E_EDIT_DRY === '1';
	await page.locator(tid('proposal-box')).fill(dry ? `${proposal.statement} ועוד` : TEXT.modelEdited);
	const hidden = await line.waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false);
	check('edit: the line hides while the box holds other words', hidden);
	if (dry) return;
	await shot(page, 'g1-edit-typing-line-hidden');
	const sentAt = Date.now();
	await page.locator(tid('proposal-send')).click();
	await until(async () => (await proposalOf(uidOf(1))).statement === TEXT.modelEdited, 'edit saved');
	const pendingSeen = (await line.count()) === 0;
	check('edit: no line right after the save (the old one is gone)', pendingSeen);
	await shot(page, 'g2-edit-saved-no-line');
	await waitForLine(page, sentAt, 'edit');
	const after = await estimateDoc(proposal.statementId);
	check('edit: a new estimate for the new text', after.status === 'ready' && after.textKey !== before.textKey, `${after.kind} ${after.cardId}`);
	const history = await db.collection(`impactEstimates/${proposal.statementId}/history`).get();
	check('edit: the previous estimate is under history', history.size === 1 && history.docs[0].data().textKey === before.textKey, `${history.size}`);
	console.info(`--- line after the edit ---\n${await line.innerText()}\n---`);
	await shot(page, 'g3-edit-new-line');
}

/** e. Classmates: nothing with the switch off (and the rules agree), the line with it on. */
async function phaseClassmates() {
	// the two who have not written pass, so the table moves to Rate
	await db.doc(`classTables/${tableId}`).update({ step: 'rate', writerUid: null, updatedAt: Date.now() });
	await db.doc(`statements/${MAIN_ID}`).update({ 'statementSettings.impactEstimate.showToClassmates': false });
	const page = await openStudent(3);
	await page.locator('.text-card').first().waitFor({ timeout: TIMEOUT });
	await page.waitForTimeout(1500);
	const cards = await page.locator('.text-card').count();
	check('classmates off: the rating cards are there', cards >= 2, `${cards} cards`);
	check('classmates off: no line on any card', (await page.locator(tid('estimate-line')).count()) === 0);
	await shot(page, 'e1-classmate-rate-switch-off');
	const other = await proposalOf(uidOf(1));
	const readOther = (proposalId, mainId) =>
		page.evaluate(
			async ({ id, lesson }) => {
				// The app's own Firestore instance and helpers: what a curious student's phone could run.
				const fb = await import('/src/lib/firebase.ts');
				const out = {};
				try {
					const snap = await fb.getDocFromServer(fb.doc(fb.db, 'impactEstimates', id));
					out.get = snap.exists() ? 'read' : 'missing';
				} catch (error) {
					out.get = error.code;
				}
				try {
					const snap = await fb.getDocs(
						fb.query(fb.collection(fb.db, 'impactEstimates'), fb.where('mainId', '==', lesson), fb.where('status', '==', 'ready')),
					);
					out.list = `read ${snap.size}`;
				} catch (error) {
					out.list = error.code;
				}

				return out;
			},
			{ id: proposalId, lesson: mainId },
		);
	const denied = await readOther(other.statementId, MAIN_ID);
	check('classmates off: a direct read of another student estimate is denied', denied.get === 'permission-denied', JSON.stringify(denied));
	check('classmates off: the class query is denied too', denied.list === 'permission-denied', JSON.stringify(denied));

	// a link to someone else's explanation page is the lesson's normal door, with no message
	await page.goto(`${BASE_URL}${studentPath(MAIN_ID)}/estimate/${other.statementId}`, { waitUntil: 'domcontentloaded' });
	await page.waitForURL(new RegExp(`/m/${MAIN_ID}$`), { timeout: TIMEOUT });
	await page.locator('.text-card').first().waitFor({ timeout: TIMEOUT });
	check('classmates off: a deep link to the page lands in the lesson', (await page.locator(tid('estimate-page')).count()) === 0);

	await db.doc(`statements/${MAIN_ID}`).update({ 'statementSettings.impactEstimate.showToClassmates': true });
	await page.waitForTimeout(2500);
	check('classmates on: no line slides into a card already on screen', (await page.locator(tid('estimate-line')).count()) === 0);
	await page.reload({ waitUntil: 'domcontentloaded' });
	await page.locator(tid('estimate-line')).first().waitFor({ timeout: TIMEOUT });
	const lines = await page.locator(tid('estimate-line')).count();
	check('classmates on: the rating cards show the line after a refresh', lines >= 2, `${lines} lines`);
	const allowed = await readOther(other.statementId, MAIN_ID);
	check('classmates on: the same read is allowed', allowed.get === 'read' && /^read [1-9]/.test(allowed.list), JSON.stringify(allowed));
	await checkLayout(page, 'rating cards');
	await shot(page, 'e2-classmate-rate-switch-on');
	await page.locator(tid('estimate-why')).first().click();
	await page.waitForURL(/\/estimate\//, { timeout: TIMEOUT });
	await page.locator('[data-testid=estimate-page][data-state=ready]').waitFor({ timeout: TIMEOUT });
	const explained = await checkLayout(page, 'classmate explanation page');
	check('classmates on: "why?" opens the page with the neutral wording', explained.includes('הבנתי שההצעה היא:') && !explained.includes('שלך'));
	check('classmates on: the proposal as written is shown', explained.includes(TEXT.modelEdited) || explained.includes(TEXT.hypothesis) || explained.includes(TEXT.model));
	await shot(page, 'e3-classmate-explanation-page');
	await page.getByText('חזרה לשיעור').click();
	await page.locator(tid('estimate-line')).first().waitFor({ timeout: TIMEOUT });
	check('classmates on: back to the same rating cards', (await page.locator(tid('estimate-line')).count()) === lines);
	// the teacher moves the lesson on while a student reads a page: the phone follows the lesson
	await page.locator(tid('estimate-why')).first().click();
	await page.locator('[data-testid=estimate-page][data-state=ready]').waitFor({ timeout: TIMEOUT });
	const stepField = 'statementSettings.lessonPlan.stepIndex';
	const stepIndex = (await mainDoc()).statementSettings.lessonPlan.stepIndex;
	await db.doc(`statements/${MAIN_ID}`).update({ [stepField]: stepIndex + 1 });
	const followed = await page.waitForURL(new RegExp(`/m/${MAIN_ID}$`), { timeout: TIMEOUT }).then(() => true, () => false);
	check('a page returns to the lesson by itself when the teacher moves the step', followed);
	await db.doc(`statements/${MAIN_ID}`).update({ [stepField]: stepIndex });
}

/** f. The console: status line, the line on each proposal, her page, the failed note. */
async function phaseTeacher() {
	const failing = await proposalOf(uidOf(2));
	const page = await openTeacher(`${teacherPath(MAIN_ID)}?view=texts`);
	await page.locator('.proposal-block').first().waitFor({ timeout: TIMEOUT });
	await page.locator(tid('estimate-line')).first().waitFor({ timeout: TIMEOUT });
	const status = await page.locator(tid('estimate-status')).innerText();
	check('teacher: the status line', /הערכת השפעה פועלת · יוקר המחיה/.test(status) && /שינוי/.test(status), status);
	check('teacher: a line on each estimated proposal', (await page.locator(tid('estimate-line')).count()) === 2, `${await page.locator(tid('estimate-line')).count()}`);
	check('teacher: no failed note yet', (await page.locator(tid('estimate-failed')).count()) === 0);
	// one estimate fails: the document the worker leaves then is the request with `failed`, nothing else
	const ready = await estimateDoc(failing.statementId);
	await db.doc(`impactEstimates/${failing.statementId}`).set({
		proposalId: ready.proposalId,
		mainId: ready.mainId,
		authorId: ready.authorId,
		status: 'failed',
		textKey: ready.textKey,
		createdAt: ready.createdAt,
		lastUpdate: Date.now(),
	});
	await page.locator(tid('estimate-failed')).waitFor({ timeout: TIMEOUT });
	check('teacher: the failed note', (await page.locator(tid('estimate-failed')).innerText()).includes('החישוב לא הצליח, והתלמידים לא רואים דבר.'));
	await checkLayout(page, 'console');
	await shot(page, 'f3-teacher-what-they-wrote');
	check('teacher: the other proposal keeps its line', (await page.locator(tid('estimate-line')).count()) === 1);
	const author = await openStudent(2);
	await author.locator('.frame').waitFor({ timeout: TIMEOUT });
	await author.waitForTimeout(2500);
	check(
		'teacher-only: the author of the failed one sees no line and no note',
		(await author.locator(`${tid('estimate-failed')}, [data-estimate-link="${failing.statementId}"]`).count()) === 0,
	);
	await shot(author, 'f4-failed-author-sees-nothing');
	await db.doc(`impactEstimates/${failing.statementId}`).set(ready);
	await until(async () => (await page.locator(tid('estimate-line')).count()) === 2, 'the estimate is back');

	await page.locator(`[data-estimate-link="${failing.statementId}"]`).click();
	await page.waitForURL(/\/t\/.*\/estimate\//, { timeout: TIMEOUT });
	await page.locator('[data-testid=estimate-page][data-state=ready]').waitFor({ timeout: TIMEOUT });
	const explained = await checkLayout(page, 'teacher explanation page');
	check('teacher page: her look, with the back bar', (await page.locator('.teacher-back-bar, [class*=back-bar]').count()) > 0);
	check('teacher page: neutral wording and the proposal as written', explained.includes('הבנתי שההצעה היא:') && explained.includes(TEXT.hypothesis), explained.slice(0, 300).replace(/\n/g, ' / '));
	check('teacher page: the way back is "מה כתבו"', (await page.getByText('מה כתבו').count()) > 0);
	const surface = await page.evaluate(() => document.documentElement.getAttribute('data-surface') ?? document.body.className);
	console.info(`teacher page surface: ${surface}`);
	await shot(page, 'f5-teacher-explanation-page');
	await page.getByText('מה כתבו').first().click();
	await page.waitForURL(/view=texts/, { timeout: TIMEOUT });
	await page.locator(tid('estimate-line')).first().waitFor({ timeout: TIMEOUT });
	check('teacher page: back to "what they wrote"', true);
	await page.locator(tid('estimate-status')).getByText('שינוי').click();
	await page.locator(tid('estimate-settings')).waitFor({ timeout: TIMEOUT });
	check('teacher: "שינוי" opens the settings on the group', await page.locator(tid('estimate-settings-on')).isChecked());
	await shot(page, 'f6-teacher-change-opens-settings');
}

const RUN = {
	seed: phaseSeed,
	off: phaseOff,
	settings: phaseSettings,
	before: phaseBefore,
	model: phaseModel,
	pages: phasePages,
	hypothesis: phaseHypothesis,
	edit: phaseEdit,
	classmates: phaseClassmates,
	teacher: phaseTeacher,
};

try {
	for (const phase of phases) {
		if (!RUN[phase]) throw new Error(`unknown phase: ${phase}`);
		console.info(`\n== ${phase} ==`);
		await RUN[phase]();
		for (const context of open.splice(0)) await context.close();
	}
	check(`the app talks to this suite (firestore ${FIRESTORE_PORT}, functions ${FUNCTIONS_PORT})`, wrongPorts.length === 0 && seenPorts.has(String(FIRESTORE_PORT)), `ports seen: ${[...seenPorts].join(', ')} ${wrongPorts.slice(0, 2).join(' | ')}`);
	check('no console errors and no permission-denied', consoleErrors.length === 0, consoleErrors.slice(0, 6).join(' || '));
} catch (error) {
	failures += 1;
	console.error(`E2E IMPACT ESTIMATE: stopped: ${error.message}`);
	for (const context of open) {
		const page = context.pages()[0];
		if (page) await page.screenshot({ path: join(SHOTS, `zz-stopped-${Date.now()}.png`), fullPage: true }).catch(() => undefined);
	}
} finally {
	await browser.close();
}
for (const line of timings) console.info(line);
console.info(failures === 0 ? `E2E IMPACT ESTIMATE: green (${BASE_URL})` : `E2E IMPACT ESTIMATE: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
