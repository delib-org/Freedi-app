// E2E of a needs game whose students open the groups (Trello AWWG2n4f): one opens a group and
// shows a QR, others scan it or type its digits, one leaves, and the server seats whoever is left.
//
//   node scripts/e2e-needs-open-groups.mjs [--shots=<folder>]   (what must run first: needs-e2e.mjs)
import { BASE_URL } from './e2e-env.mjs';
import { TIMEOUT, noOverflow, openNeedsE2e } from './needs-e2e.mjs';

const SECONDS = {
	'waiting.countdown': 1,
	'opening.watch': 2,
	'side.choose': 90,
	'tables.seat': 120,
	'needs.round': 60,
	'needs.write': 90,
};
const NARROW = { width: 360, height: 740 };

const { mainId, db, check, joinPhone, openTeacher, play, readGame, sees, shot } =
	await openNeedsE2e({ seconds: SECONDS, extra: { settings: { groupsBy: 'students' } } });

const groupOn = (page) => page.getByTestId('needs-group');
const readTables = async () =>
	(await db.collection('classTables').where('mainId', '==', mainId).get()).docs.map((d) =>
		d.data(),
	);

/** What a phone's camera reads from the picture on the screen. Null when this browser cannot. */
async function scan(page) {
	const png = (await page.locator('.needs-qr__image').screenshot()).toString('base64');

	return page.evaluate(async (data) => {
		if (!('BarcodeDetector' in window)) return null;
		const image = new Image();
		image.src = `data:image/png;base64,${data}`;
		await image.decode();
		const [found] = await new BarcodeDetector({ formats: ['qr_code'] }).detect(image);

		return found?.rawValue ?? '';
	}, png);
}

await play(async () => {
	const teacher = await openTeacher();
	const phones = await Promise.all(['נועה', 'אבי', 'דנה', 'עומר', 'גיל'].map(joinPhone));
	const [noa, avi, dana, omer, gil] = phones;
	await noa.setViewportSize(NARROW);
	await teacher.getByTestId('needs-primary').click();
	await Promise.all(
		phones.map(async (page, i) => {
			const thumb = page.locator('input[type=range]');
			await thumb.focus();
			await thumb.press(i % 2 ? 'ArrowRight' : 'ArrowLeft');
			await sees(page.getByTestId('needs-side-state'), 'בחרתם', `phone ${i + 1} chose`);
		}),
	);

	await teacher.getByTestId('needs-primary').click();
	await Promise.all(phones.map((page) => page.getByTestId('group-open').waitFor()));
	check('nobody is seated by the computer', (await readTables()).length === 0);
	await Promise.all([shot(noa, 'open-1-phone'), shot(teacher, 'open-1-teacher')]);

	await noa.getByTestId('group-open').click();
	await noa.getByTestId('group-qr').waitFor();
	const code = (await noa.getByTestId('group-code').textContent()).trim();
	check('the group has four digits', /^\d{4}$/.test(code), code);
	const link = await scan(noa);
	if (link === null) console.info('SKIP  this browser cannot read a QR');
	else check('the QR leads to this group', link.endsWith(`/m/${mainId}?group=${code}`), link);
	await shot(noa, 'open-2-qr');
	check('the QR fits a phone of 360 px', await noOverflow(noa));

	await avi.goto(`${BASE_URL}/m/${mainId}?group=${code}`, { waitUntil: 'domcontentloaded' });
	await sees(groupOn(avi), 'נועה', 'a scanned link joins the group');
	check('the code leaves the address', !avi.url().includes('group='), avi.url());

	await dana.getByTestId('group-code-input').fill(code === '0000' ? '1111' : '0000');
	await dana.getByTestId('group-join').click();
	await sees(dana.getByTestId('needs-open'), 'לא', 'a wrong code says so');
	await shot(dana, 'open-3-wrong-code');
	await dana.getByTestId('group-code-input').fill(code);
	await dana.getByTestId('group-join').click();
	await sees(groupOn(dana), 'אבי', 'typed digits join the group');
	await sees(groupOn(noa), 'דנה', 'the first student sees who came');
	await shot(noa, 'open-4-full');

	await dana.getByTestId('group-leave').click();
	await dana.getByTestId('group-open').waitFor({ timeout: TIMEOUT });
	check('a student can leave', true);
	await sees(teacher.getByTestId('needs-unseated'), '3', 'the stage counts who has no group');
	await shot(teacher, 'open-5-teacher');
	const stage = await teacher.locator('body').innerText();
	check('and does not name them', !stage.includes('עומר') && !stage.includes('גיל'));

	await teacher.getByTestId('needs-primary').click();
	const from = Date.now();
	let tables = await readTables();
	const seated = () => tables.flatMap(({ memberUids }) => memberUids).length;
	while (seated() < 5 && Date.now() - from < TIMEOUT) {
		await teacher.waitForTimeout(200);
		tables = await readTables();
	}
	console.info(`      seated after ${Date.now() - from} ms`);
	const uids = tables.flatMap(({ memberUids }) => memberUids);
	check(
		'everybody sits in one group when the step ends',
		uids.length === 5 && new Set(uids).size === 5,
		tables.map(({ memberUids }) => memberUids.length).join(),
	);
	check('the game doc holds no code', !JSON.stringify(await readGame()).includes('groupCode'));
	await sees(gil.locator('body'), 'קבוצ', 'a placed student is told');
	await gil.waitForTimeout(800);
	await Promise.all([shot(gil, 'open-6-placed'), shot(teacher, 'open-6-teacher')]);
});
