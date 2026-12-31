// The fixes after the third class, on real phones: names on the entry screen, a fixed name, the
// floor a student takes by a press, a group that writes before the class, the information layer
// that keeps typed text, and a student who comes back from another browser with one press of the
// teacher. Two groups of two. Only made-up names and sentences.
//   node scripts/e2e-needs-own-pace.mjs [--shots=<folder>]     (what must run first: needs-e2e.mjs)
import { noOverflow, openNeedsE2e } from './needs-e2e.mjs';

const WAIT = 30_000;
/** After the second in which a double tap does not end a turn that just began. */
const GUARD_MS = 1_200;
const NAMES = ['דנה', 'רוני', 'גיל', 'טלי'];
const SECONDS = {
	'waiting.countdown': 2,
	'opening.watch': 3,
	'side.choose': 6,
	'tables.seat': 4,
	'needs.explain': 8,
	'needs.round': 120,
	'needs.write': 60,
};

const { mainId, db, check, joinPhone, openTeacher, shot, sees, play } = await openNeedsE2e({
	seconds: SECONDS,
	extra: { settings: { tableSize: 2 } },
});
const settled = (page) => page.waitForTimeout(500);
const visible = (page, id) => page.getByTestId(id).isVisible();

await play(async () => {
	const teacher = await openTeacher({ width: 1366, height: 768 });
	const pages = new Map();
	for (const name of NAMES) pages.set(name, await joinPhone(name));
	for (const name of NAMES)
		await sees(teacher.getByTestId('needs-names'), name, 'the entry screen shows who is in');
	const dana = pages.get('דנה');
	await dana.getByTestId('my-name').click();
	const field = dana.getByTestId('my-name-card').locator('input');
	await field.fill('דנה כהן');
	await settled(dana);
	await shot(dana, 'phone-fix-my-name');
	await dana.getByTestId('my-name-save').click();
	await sees(teacher.getByTestId('needs-names'), 'דנה כהן', 'a fixed name reaches the teacher');
	pages.set('דנה כהן', dana);
	pages.delete('דנה');
	await settled(teacher);
	await shot(teacher, 'stage-names');

	await teacher.getByTestId('needs-primary').click();
	await dana.getByTestId('floor-take').waitFor({ timeout: 60_000 });
	const subs = await db.collection('statementsSubscribe').where('statementId', '==', mainId).get();
	const tables = await db.collection('classTables').where('mainId', '==', mainId).get();
	const nameOf = Object.fromEntries(
		subs.docs.map((d) => d.data()).map(({ userId, user }) => [userId, user?.displayName]),
	);
	const danaTable = tables.docs
		.map((d) => d.data())
		.find(({ memberUids }) => memberUids.some((uid) => nameOf[uid] === 'דנה כהן'));
	const mateName = danaTable.memberUids.map((uid) => nameOf[uid]).find((n) => n !== 'דנה כהן');
	const mate = pages.get(mateName);
	const slow = [...pages].find(([name]) => name !== 'דנה כהן' && name !== mateName)[1];
	check('two groups of two', tables.size === 2 && danaTable.memberUids.length === 2);

	await settled(dana);
	await shot(dana, 'phone-round-free');
	await dana.getByTestId('floor-take').click();
	const finish = dana.getByTestId('floor-finish');
	await finish.waitFor({ timeout: WAIT });
	check('the same button says "I have finished"', (await finish.innerText()).includes('סיימתי'));
	check('nobody else can take the floor', await mate.getByTestId('floor-take').isDisabled());
	await shot(dana, 'phone-round-mine');
	await shot(mate, 'phone-round-other');
	await dana.waitForTimeout(GUARD_MS);
	await finish.click();
	await mate.waitForFunction(
		() => document.querySelector('[data-testid="floor-take"]')?.disabled === false,
		undefined,
		{ timeout: WAIT },
	);
	await mate.getByTestId('floor-take').click();
	await mate.getByTestId('floor-finish').waitFor({ timeout: WAIT });
	await mate.waitForTimeout(GUARD_MS);
	await mate.getByTestId('floor-finish').click();
	const text = dana.getByTestId('need-text');
	await text.waitFor({ timeout: WAIT });
	check('the group writes and the other still talks', await visible(slow, 'floor-take'));
	await sees(teacher.getByTestId('needs-status'), '1 מתוך 2', 'the teacher sees who writes');
	await shot(teacher, 'stage-round');

	await text.fill('אני צריכה מקום שקט');
	await dana.getByTestId('needs-info-open').click();
	await dana.getByTestId('needs-info').waitFor({ timeout: WAIT });
	await settled(dana);
	await shot(dana, 'phone-info');
	await dana.goBack();
	await dana.getByTestId('needs-info').waitFor({ state: 'detached', timeout: WAIT });
	check('the text waited under the information', (await text.inputValue()).includes('מקום שקט'));
	await dana.getByTestId('need-send').click();
	await dana.getByTestId('needs-write-state').waitFor({ timeout: WAIT });
	await shot(dana, 'phone-write');

	// The same student from another browser: her name, "yes, it is me", one press of the teacher.
	const again = await joinPhone('דנה כהן', { returning: true });
	await teacher.getByTestId('return-row').waitFor({ timeout: WAIT });
	await settled(teacher);
	await shot(teacher, 'stage-return-request');
	await shot(again, 'phone-return-waiting');
	await teacher.getByTestId('return-approve').click();
	await again
		.getByTestId('need-text')
		.or(again.getByTestId('needs-write-state'))
		.first()
		.waitFor({ timeout: WAIT });
	await dana.getByTestId('seat-moved').waitFor({ timeout: WAIT });
	check('the old phone says that the game goes on elsewhere', true);
	const table = (await db.doc(`classTables/${danaTable.tableId}`).get()).data();
	check('the group is still of two', table.memberUids.length === 2);
	const needs = await db.collection('classRawNeeds').where('mainId', '==', mainId).get();
	check('her need came with her, once', needs.size === 1, `${needs.size}`);
	await settled(again);
	await shot(again, 'phone-returned');
	for (const page of [teacher, again, mate, slow])
		check('no sideways scroll', await noOverflow(page));
});
