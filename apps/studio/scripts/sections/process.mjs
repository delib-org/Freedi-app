// The `process` section of the Studio backend e2e: a process (תהליך), its stages
// and the activities they reference, against the SOLO emulator suite.
//
//   npm run solo -- node apps/studio/scripts/e2e-backend.mjs --only=process
//
// It needs no LLM key and builds its own organization, people and fixtures, so it
// can run alone. Fixtures are written with the emulator owner token (rules ignored).
import { call, check, fsGet, fsList, fsSet, refused, signUp } from '../lib/emulator.mjs';

const NOW = Date.now();
const stamp = NOW;

function statementDoc(id, { creator, type = 'question', parentId = 'top', title, extra = {} }) {
	return {
		statementId: id,
		statement: title ?? `Title of ${id}`,
		statementType: type,
		parentId,
		topParentId: parentId === 'top' ? id : parentId,
		parents: parentId === 'top' ? [] : [parentId],
		creatorId: creator.uid,
		creator: { uid: creator.uid, displayName: creator.email, email: creator.email },
		createdAt: NOW,
		lastUpdate: NOW,
		consensus: 0,
		...extra,
	};
}

const stageId = (tag) => `stage-${tag}-${stamp}`;
const linkedIds = (process, id) => process.stages.find((s) => s.stageId === id)?.activities.map((a) => a.activityId) ?? [];

export async function runProcessSection() {
	console.log('\n── process ──');

	// ── Cast ────────────────────────────────────────────────────────────────
	const sysadmin = await signUp(`proc-sysadmin+${stamp}@example.com`);
	const owner = await signUp(`proc-owner+${stamp}@example.com`);
	const viewer = await signUp(`proc-viewer+${stamp}@example.com`);
	const outsider = await signUp(`proc-outsider+${stamp}@example.com`);
	await fsSet(`usersV2/${sysadmin.uid}`, { uid: sysadmin.uid, displayName: 'Sys Admin', email: sysadmin.email, systemAdmin: true });
	await fsSet(`usersV2/${owner.uid}`, { uid: owner.uid, displayName: 'Dana Consultant', email: owner.email });

	const org = await call('fn_createOrganization', sysadmin.idToken, { name: 'Hazorea (stand-in)', ownerEmail: owner.email, defaultLanguage: 'he' });
	const orgId = org.organizationId;
	await call('fn_acceptOrgInvite', owner.idToken, { token: new URL(org.inviteLink).searchParams.get('token') });
	// A viewer cannot be invited yet (the role is reserved), so the membership is written directly.
	await fsSet(`organizationMembers/${orgId}--${viewer.uid}`, {
		memberId: `${orgId}--${viewer.uid}`,
		organizationId: orgId,
		userId: viewer.uid,
		email: viewer.email,
		displayName: 'Viewer',
		role: 'viewer',
		addedAt: NOW,
		addedBy: owner.uid,
		lastUpdate: NOW,
	});
	const base = (extra) => ({ organizationId: orgId, ...extra });
	const stageSave = (token, processId, id, stage, extra = {}) =>
		call('fn_studioProcessStageSave', token, base({ processId, stageId: id, stage, ...extra }));
	const linkTo = (token, processId, id, refs, move) =>
		call('fn_studioProcessLinkActivity', token, base({ processId, stageId: id, refs, move }));
	const readProcess = (processId) => fsGet(`studioProcesses/${orgId}--${processId}`);
	const adminRole = async (uid, statementId) => (await fsGet(`statementsSubscribe/${uid}--${statementId}`))?.role;
	const orgActivityIds = async () => (await fsList('organizationActivities', (d) => d.organizationId === orgId)).map((d) => d.statementId);
	const questionCount = async () => (await fsGet(`organizations/${orgId}`))?.questionCount;

	// ── Create ──────────────────────────────────────────────────────────────
	const deniedViewer = await refused('fn_studioProcessCreate', viewer.idToken, base({ name: 'Nope', goal: 'No' }));
	const deniedOutsider = await refused('fn_studioProcessCreate', outsider.idToken, base({ name: 'Nope', goal: 'No' }));
	check('create: a viewer and a stranger are refused', deniedViewer?.code === 'PERMISSION_DENIED' && deniedOutsider?.code === 'PERMISSION_DENIED', `${deniedViewer?.code}/${deniedOutsider?.code}`);

	const minted = `proc-${stamp}`;
	const created = await call('fn_studioProcessCreate', owner.idToken, base({ name: 'Hazorea charter', goal: 'A charter the village signs', alreadyHappened: true, processId: minted }));
	const again = await call('fn_studioProcessCreate', owner.idToken, base({ name: 'Hazorea charter', goal: 'A charter the village signs', alreadyHappened: true, processId: minted }));
	const processId = created.processId;
	const top = await fsGet(`statements/${processId}`);
	const doc0 = await readProcess(processId);
	check('create: top question + process document, retry returns the same process', processId === minted && again.processId === minted && top?.parentId === 'top' && top?.organizationId === orgId && doc0?.status === 'planning' && doc0?.alreadyHappened === true && doc0?.version === 1 && doc0?.stages.length === 0, JSON.stringify({ v: doc0?.version, stages: doc0?.stages?.length }));
	check('create: the process counts as one board card', (await questionCount()) === 1, String(await questionCount()));

	// ── Fixtures (outside the organization's tree) ──────────────────────────
	const sq1 = `sq1-${stamp}`;
	const sq2 = `sq2-${stamp}`;
	const surveyId = `survey-${stamp}`;
	const docId = `signdoc-${stamp}`;
	const tableId = `tables-${stamp}`;
	const foreignTableId = `tables-foreign-${stamp}`;
	const lessonId = `lesson-${stamp}`;
	const foreignLessonId = `lesson-foreign-${stamp}`;
	const strangerStatement = `stranger-${stamp}`;
	const joinIds = Array.from({ length: 14 }, (_, i) => `join${i}-${stamp}`);
	await fsSet(`statements/${sq1}`, statementDoc(sq1, { creator: sysadmin, title: 'What should the village fix?', extra: { questionSettings: { questionType: 'mass-consensus' }, sourceApp: 'mass-consensus' } }));
	await fsSet(`statements/${sq2}`, statementDoc(sq2, { creator: sysadmin, title: 'Second question', extra: { questionSettings: { questionType: 'mass-consensus' }, sourceApp: 'mass-consensus' } }));
	await fsSet(`surveys/${surveyId}`, { surveyId, title: 'Residents survey', questionIds: [sq1, sq2], creatorId: owner.uid });
	await fsSet(`statements/${docId}`, statementDoc(docId, { creator: sysadmin, type: 'document', title: 'Village charter', extra: { isDocument: true, sourceApp: 'sign' } }));
	await fsSet(`tableAssignments/${tableId}`, { tableAssignmentId: tableId, hostUid: owner.uid, title: 'Table registration', status: 'registrationOpen', createdAt: NOW, lastUpdate: NOW });
	await fsSet(`tableAssignments/${foreignTableId}`, { tableAssignmentId: foreignTableId, hostUid: outsider.uid, title: 'Not ours', status: 'registrationOpen', createdAt: NOW, lastUpdate: NOW });
	await fsSet(`statements/${lessonId}`, statementDoc(lessonId, { creator: owner, title: 'Lesson one', extra: { statementSettings: { lessonPlan: { steps: [] } } } }));
	await fsSet(`statements/${foreignLessonId}`, statementDoc(foreignLessonId, { creator: sysadmin, title: 'Someone elses lesson', extra: { statementSettings: { lessonPlan: { steps: [] } } } }));
	await fsSet(`statements/${strangerStatement}`, statementDoc(strangerStatement, { creator: outsider, title: 'Not ours' }));
	for (const id of joinIds) {
		await fsSet(`statements/${id}`, statementDoc(id, { creator: owner, title: `Table ${id}`, extra: { sourceApp: 'join' } }));
	}

	// ── Six stages ──────────────────────────────────────────────────────────
	const stages = [
		{ id: stageId('mc'), name: 'Residents say what matters', tool: 'massConsensus', purpose: 'collect' },
		{ id: stageId('reg'), name: 'Register to tables', tool: 'tables', purpose: 'register' },
		{ id: stageId('join'), name: 'Table evenings', tool: 'join', purpose: 'converge' },
		{ id: stageId('sign'), name: 'Charter for comment', tool: 'sign', purpose: 'comment' },
		{ id: stageId('class'), name: 'The school lesson', tool: 'class', purpose: 'draft' },
		{ id: stageId('out'), name: 'The vote at the ballot box', tool: 'outside', purpose: 'decide' },
	];
	for (const [index, stage] of stages.entries()) {
		await stageSave(owner.idToken, processId, stage.id, {
			name: stage.name,
			tool: stage.tool,
			purpose: stage.purpose,
			sourceStageIds: index > 0 ? [stages[index - 1].id] : [],
		});
	}
	const doc6 = await readProcess(processId);
	check('stages: six saved in order, new ones closed (already happened), sources kept', doc6?.stages.length === 6 && doc6.stages.map((s) => s.stageId).join() === stages.map((s) => s.id).join() && doc6.stages.every((s) => s.state === 'closed') && doc6.stages[3].sourceStageIds[0] === stages[2].id && doc6.version === 7, `v${doc6?.version}`);
	const badStage = await refused('fn_studioProcessStageSave', owner.idToken, base({ processId, stageId: 'x', stage: { name: 'Bad', tool: 'sign' } }));
	const badSource = await refused('fn_studioProcessStageSave', owner.idToken, base({ processId, stageId: stages[1].id, stage: { sourceStageIds: [stages[1].id] } }));
	check('stages: a malformed client id and a stage as its own source are refused', badStage?.code === 'INVALID_ARGUMENT' && badSource?.code === 'INVALID_ARGUMENT', `${badStage?.code}/${badSource?.code}`);
	const viewerSave = await refused('fn_studioProcessStageSave', viewer.idToken, base({ processId, stageId: stageId('v'), stage: { name: 'V', tool: 'sign' } }));
	check('stages: a viewer cannot write', viewerSave?.code === 'PERMISSION_DENIED', viewerSave?.code);

	// ── Resolve (dry run) ───────────────────────────────────────────────────
	const activitiesBefore = (await orgActivityIds()).length;
	const resolved = await call('fn_studioProcessResolveRef', owner.idToken, base({
		refs: [
			{ kind: 'survey', id: surveyId },
			{ kind: 'statement', id: docId },
			{ kind: 'tableAssignment', id: tableId },
			{ kind: 'statement', id: lessonId },
			{ kind: 'statement', id: strangerStatement },
			{ kind: 'tableAssignment', id: foreignTableId },
			{ kind: 'statement', id: foreignLessonId },
		],
	}));
	const [rSurvey, rDoc, rTable, rLesson, rStranger, rForeignTable, rForeignLesson] = resolved.items;
	check('resolve: tool, title and verdict per link', rSurvey.tool === 'massConsensus' && rSurvey.title === 'Residents survey' && rSurvey.activityId === sq1 && rDoc.tool === 'sign' && rTable.tool === 'tables' && rLesson.tool === 'class' && [rSurvey, rDoc, rTable, rLesson].every((r) => r.allowed), JSON.stringify(resolved.items.map((r) => [r.kind, r.tool, r.allowed])));
	check('resolve: a stranger statement, a foreign registration and a lesson of another teacher are refused with a reason', !rStranger.allowed && rStranger.reason === 'not-in-organization' && !rForeignTable.allowed && rForeignTable.reason === 'not-host' && !rForeignLesson.allowed && rForeignLesson.reason === 'not-teacher', JSON.stringify([rStranger.reason, rForeignTable.reason, rForeignLesson.reason]));
	check('resolve: writes nothing', (await orgActivityIds()).length === activitiesBefore);

	// ── Link: statement, survey, registration, lesson ───────────────────────
	const surveyLink = await linkTo(owner.idToken, processId, stages[0].id, [{ kind: 'survey', id: surveyId, label: 'Round one' }]);
	const surveyRecord = await fsGet(`organizationActivities/${orgId}--${sq1}`);
	check('link survey: head question is the activity, a record with viaProcess, every admin granted, no board card', surveyLink.activityIds[0] === sq1 && surveyRecord?.viaProcess === true && surveyRecord?.surveyId === surveyId && surveyRecord?.surveyQuestionIds?.length === 2 && (await adminRole(owner.uid, sq2)) === 'admin' && (await questionCount()) === 1, JSON.stringify({ rec: surveyRecord?.viaProcess, count: await questionCount() }));
	await linkTo(owner.idToken, processId, stages[1].id, [{ kind: 'tableAssignment', id: tableId }]);
	await linkTo(owner.idToken, processId, stages[3].id, [{ kind: 'statement', id: docId }]);
	await linkTo(owner.idToken, processId, stages[4].id, [{ kind: 'statement', id: lessonId }]);
	const afterLinks = await readProcess(processId);
	const records = await orgActivityIds();
	check('link table + lesson: references only, no record and no grant', linkedIds(afterLinks, stages[1].id)[0] === tableId && linkedIds(afterLinks, stages[4].id)[0] === lessonId && !records.includes(tableId) && !records.includes(lessonId), records.join());
	check('link document: a Sign document gets a viaProcess record and the admin subscription', records.includes(docId) && (await adminRole(owner.uid, docId)) === 'admin' && afterLinks.activityIds.length === 4, `${afterLinks.activityIds.length} activityIds`);

	// ── Twelve refs in one call; one bad ref → none added ───────────────────
	const twelve = await linkTo(owner.idToken, processId, stages[2].id, joinIds.slice(0, 12).map((id, i) => ({ kind: 'statement', id, label: `Table ${i + 1}` })));
	const afterTwelve = await readProcess(processId);
	check('link: twelve sessions in one call, labels kept', twelve.activityIds.length === 12 && linkedIds(afterTwelve, stages[2].id).length === 12 && afterTwelve.stages[2].activities[4].label === 'Table 5', `${twelve.activityIds.length}`);

	const recordsBefore = (await orgActivityIds()).length;
	const oneBad = await refused('fn_studioProcessLinkActivity', owner.idToken, base({
		processId,
		stageId: stages[2].id,
		refs: [
			{ kind: 'statement', id: joinIds[12] },
			{ kind: 'statement', id: strangerStatement },
			{ kind: 'statement', id: joinIds[13] },
		],
	}));
	const afterBad = await readProcess(processId);
	check('link: one refused ref among three adds none, names the odd one, writes no record', oneBad?.code === 'PERMISSION_DENIED' && JSON.stringify(oneBad?.details ?? '').includes(strangerStatement) && linkedIds(afterBad, stages[2].id).length === 12 && (await orgActivityIds()).length === recordsBefore, `${oneBad?.code} ${JSON.stringify(oneBad?.details)}`);
	const foreignTable = await refused('fn_studioProcessLinkActivity', owner.idToken, base({ processId, stageId: stages[1].id, refs: [{ kind: 'tableAssignment', id: foreignTableId }] }));
	const foreignLesson = await refused('fn_studioProcessLinkActivity', owner.idToken, base({ processId, stageId: stages[4].id, refs: [{ kind: 'statement', id: foreignLessonId }] }));
	check('link: a foreign registration and another teacher lesson are refused', foreignTable?.code === 'PERMISSION_DENIED' && foreignLesson?.code === 'PERMISSION_DENIED', `${foreignTable?.code}/${foreignLesson?.code}`);

	// A stage may use several tools: linking a tool the stage lacks adds it (a Join session into the Class stage).
	const beforeMixed = await readProcess(processId);
	await linkTo(owner.idToken, processId, stages[4].id, [{ kind: 'statement', id: joinIds[13], tool: 'join' }]);
	const afterMixed = await readProcess(processId);
	const mixedStage = afterMixed.stages[4];
	check('mixed tools: linking a Join session into the Class stage is accepted and adds the tool, keeping the first', JSON.stringify(mixedStage.tools) === JSON.stringify(['class', 'join']) && mixedStage.tool === 'class' && mixedStage.activities.length === beforeMixed.stages[4].activities.length + 1 && mixedStage.activities.find((a) => a.activityId === joinIds[13])?.tool === 'join', JSON.stringify(mixedStage.tools));
	const untick = await refused('fn_studioProcessStageSave', owner.idToken, base({ processId, stageId: stages[4].id, stage: { tools: ['class'] } }));
	check('mixed tools: unticking a tool that still has activities is refused', untick?.code === 'FAILED_PRECONDITION', untick?.code);
	await stageSave(owner.idToken, processId, stages[4].id, { tools: ['class', 'join', 'tables'] });
	const planned = (await readProcess(processId)).stages[4];
	check('mixed tools: a tool ticked for planning is kept, and the legacy tool stays tools[0]', JSON.stringify(planned.tools) === JSON.stringify(['class', 'join', 'tables']) && planned.tool === 'class', JSON.stringify(planned.tools));
	await stageSave(owner.idToken, processId, stages[4].id, { tools: ['class', 'join'] });
	// An unticked tool that nothing runs on goes; the Join session goes back out so later counts hold.
	await call('fn_studioProcessUnlinkActivity', owner.idToken, base({ processId, stageId: stages[4].id, activityId: joinIds[13] }));
	const afterUnlink = (await readProcess(processId)).stages[4];
	check('mixed tools: unlinking the last activity of a tool keeps the tool', JSON.stringify(afterUnlink.tools) === JSON.stringify(['class', 'join']), JSON.stringify(afterUnlink.tools));
	// A hint that does not fit the statement is ignored: the data says what it is.
	const hinted = await call('fn_studioProcessResolveRef', owner.idToken, base({ refs: [{ kind: 'statement', id: joinIds[12], tool: 'join' }, { kind: 'statement', id: joinIds[12], tool: 'class' }, { kind: 'statement', id: joinIds[12], tool: 'sign' }] }));
	check('resolve: a tool hint that fits is used; a class or sign hint on a plain question is ignored', hinted.items[0].tool === 'join' && hinted.items[1].tool === hinted.items[2].tool && hinted.items[1].tool !== 'class' && hinted.items[1].tool !== 'sign', JSON.stringify(hinted.items.map((i) => i.tool)));
	const viewerLink = await refused('fn_studioProcessLinkActivity', viewer.idToken, base({ processId, stageId: stages[2].id, refs: [{ kind: 'statement', id: joinIds[12] }] }));
	check('link: a viewer cannot link', viewerLink?.code === 'PERMISSION_DENIED', viewerLink?.code);

	// ── Move ────────────────────────────────────────────────────────────────
	const clash = await refused('fn_studioProcessLinkActivity', owner.idToken, base({ processId, stageId: stages[3].id, refs: [{ kind: 'statement', id: joinIds[0] }] }));
	check('move: an activity in another stage is refused with that stage', clash?.code === 'ALREADY_EXISTS' && JSON.stringify(clash?.details ?? '').includes(stages[2].id), `${clash?.code} ${JSON.stringify(clash?.details)}`);
	await linkTo(owner.idToken, processId, stages[3].id, [{ kind: 'statement', id: joinIds[0] }], true);
	const afterMove = await readProcess(processId);
	check('move: with move=true it leaves the first stage for the second', linkedIds(afterMove, stages[2].id).length === 11 && linkedIds(afterMove, stages[3].id).includes(joinIds[0]) && afterMove.activityIds.filter((id) => id === joinIds[0]).length === 1);

	// ── Unlink demotes; a survey another process holds is kept ──────────────
	const second = await call('fn_studioProcessCreate', owner.idToken, base({ name: 'Second process', goal: 'Reuse the survey' }));
	const secondStage = stageId('s2');
	await stageSave(owner.idToken, second.processId, secondStage, { name: 'Same survey again', tool: 'massConsensus' });
	await linkTo(owner.idToken, second.processId, secondStage, [{ kind: 'survey', id: surveyId }]);
	await call('fn_studioProcessUnlinkActivity', owner.idToken, base({ processId, stageId: stages[0].id, activityId: sq1 }));
	check('unlink: a survey another process still holds keeps its record and grants', (await fsGet(`organizationActivities/${orgId}--${sq1}`)) !== null && (await adminRole(owner.uid, sq2)) === 'admin');
	await call('fn_studioProcessUnlinkActivity', owner.idToken, base({ processId: second.processId, stageId: secondStage, activityId: sq1 }));
	check('unlink: the last reference gives the survey back (record gone, admin demoted)', (await fsGet(`organizationActivities/${orgId}--${sq1}`)) === null && (await adminRole(owner.uid, sq2)) === 'member' && (await adminRole(owner.uid, sq1)) === 'member');
	await call('fn_studioProcessUnlinkActivity', owner.idToken, base({ processId, stageId: stages[3].id, activityId: docId }));
	const unlinkAgain = await call('fn_studioProcessUnlinkActivity', owner.idToken, base({ processId, stageId: stages[3].id, activityId: docId }));
	check('unlink: a document is demoted and removed; a second unlink is a quiet no-op', (await fsGet(`organizationActivities/${orgId}--${docId}`)) === null && (await adminRole(owner.uid, docId)) === 'member' && unlinkAgain.removed === false && (await questionCount()) === 2);

	// ── Stage removal ───────────────────────────────────────────────────────
	const removeFull = await refused('fn_studioProcessStageRemove', owner.idToken, base({ processId, stageId: stages[2].id }));
	const removeOut = await call('fn_studioProcessStageRemove', owner.idToken, base({ processId, stageId: stages[5].id }));
	const removeTwice = await call('fn_studioProcessStageRemove', owner.idToken, base({ processId, stageId: stages[5].id }));
	check('remove stage: a stage with activities is refused, an empty one goes, twice is a no-op', removeFull?.code === 'FAILED_PRECONDITION' && removeOut.removed === true && removeTwice.removed === false);

	// ── Legacy top question: materialized on the first edit ─────────────────
	const legacy = await call('fn_createOrgStatement', owner.idToken, { organizationId: orgId, title: 'Old style question', kind: 'topQuestion' });
	const kids = [];
	for (const [kind, title] of [['massConsensus', 'Ideas'], ['join', 'Evening'], ['question', 'Talk']]) {
		kids.push((await call('fn_createOrgStatement', owner.idToken, { organizationId: orgId, parentId: legacy.statementId, title, kind })).statementId);
	}
	check('legacy: no process document exists before the first edit', (await readProcess(legacy.statementId)) === null);
	await stageSave(owner.idToken, legacy.statementId, stageId('legacy'), { name: 'Added later', tool: 'outside' });
	const legacyDoc = await readProcess(legacy.statementId);
	check('legacy: first edit materializes s_<id> stages in order, then the new stage', legacyDoc?.stages.map((s) => s.stageId).join() === [...kids.map((id) => `s_${id}`), stageId('legacy')].join() && legacyDoc.activityIds.join() === kids.join() && legacyDoc.name === 'Old style question', legacyDoc?.stages.map((s) => s.stageId).join());

	// ── Reorder ─────────────────────────────────────────────────────────────
	const reversed = [...legacyDoc.stages.map((s) => s.stageId)].reverse();
	await call('fn_studioProcessUpdate', owner.idToken, base({ processId: legacy.statementId, patch: { stageOrder: reversed } }));
	const notPermutation = await refused('fn_studioProcessUpdate', owner.idToken, base({ processId: legacy.statementId, patch: { stageOrder: reversed.slice(1) } }));
	const reordered = await readProcess(legacy.statementId);
	check('reorder: a permutation is applied, a partial list is refused', reordered?.stages.map((s) => s.stageId).join() === reversed.join() && notPermutation?.code === 'INVALID_ARGUMENT');

	// ── End and reopen ──────────────────────────────────────────────────────
	await call('fn_studioProcessUpdate', owner.idToken, base({ processId, patch: { status: 'goalReached', closingNote: 'The village signed.' } }));
	const ended = await readProcess(processId);
	await call('fn_studioProcessUpdate', owner.idToken, base({ processId, patch: { status: 'running' } }));
	const reopened = await readProcess(processId);
	check('end and reopen: outcome, note and end time, then back to running with them cleared', ended?.status === 'goalReached' && ended.closingNote === 'The village signed.' && ended.endedAt > 0 && reopened?.status === 'running' && reopened.endedAt === undefined && reopened.closingNote === undefined && reopened.version === ended.version + 1, `${ended?.status} -> ${reopened?.status}`);
}
