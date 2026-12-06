import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';
import { legacyStageId, type StudioProcess } from '@freedi/shared-types';
import LegacyQuestionRedirect from '../LegacyQuestionRedirect';

const mockDocs = vi.hoisted(() => ({
	state: { data: [] as StudioProcess[], loading: false, error: null as Error | null },
}));

vi.mock('@/db/process', () => ({
	useOrgProcessDocs: (orgId: string | null) =>
		orgId ? mockDocs.state : { data: [], loading: false, error: null },
}));

const mockRoute = vi.hoisted(() => ({
	params: {} as Record<string, string>,
	location: { search: '', hash: '' },
}));

// The router package resolves its own copy of React under vitest; the
// redirect only needs the three things it reads, and where it sends you.
vi.mock('react-router-dom', () => ({
	useParams: () => mockRoute.params,
	useLocation: () => mockRoute.location,
	Navigate: ({ to }: { to: string }) => <div data-testid="landing">{to}</div>,
}));

/** Splits a legacy URL the way the route `/orgs/:orgId/questions/:qId/*` would. */
function renderAt(url: string) {
	const [beforeHash, hash = ''] = url.split('#');
	const [path, search = ''] = beforeHash.split('?');
	const [, , orgId, , qId, ...rest] = path.split('/');
	mockRoute.params = { orgId, qId, '*': rest.join('/') };
	mockRoute.location = { search: search ? `?${search}` : '', hash: hash ? `#${hash}` : '' };

	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-legacy-redirect">
			<LegacyQuestionRedirect />
		</TranslationProvider>,
	);
}

function storedProcess(stageId: string, activityId: string): StudioProcess {
	return {
		processDocId: 'org-1--q1',
		organizationId: 'org-1',
		processId: 'q1',
		name: 'P',
		status: 'running',
		stages: [
			{
				stageId,
				name: 'S',
				tool: 'sign',
				state: 'open',
				sourceStageIds: [],
				keyNumbers: [],
				outsideLinks: [],
				activities: [
					{
						kind: 'statement',
						activityId,
						statementId: activityId,
						title: 'T',
						addedBy: 'a',
						addedAt: 1,
					},
				],
			},
		],
		activityIds: [activityId],
		createdBy: 'a',
		createdAt: 1,
		lastUpdate: 1,
		version: 1,
	};
}

const landing = () => screen.getByTestId('landing').textContent;

describe('LegacyQuestionRedirect', () => {
	afterEach(() => {
		cleanup();
		mockDocs.state = { data: [], loading: false, error: null };
	});

	it('sends the bare question path to the process', () => {
		renderAt('/orgs/org-1/questions/q1');

		expect(landing()).toBe('/orgs/org-1/processes/q1');
	});

	it('sends ?activity= with no stored document to the derived stage of that activity', () => {
		renderAt('/orgs/org-1/questions/q1?activity=a1');

		expect(landing()).toBe(`/orgs/org-1/processes/q1/stages/${legacyStageId('a1')}?activity=a1`);
	});

	it('sends ?activity= to the stored stage that holds the activity', () => {
		mockDocs.state = { data: [storedProcess('s_custom', 'a1')], loading: false, error: null };
		renderAt('/orgs/org-1/questions/q1?activity=a1');

		expect(landing()).toBe('/orgs/org-1/processes/q1/stages/s_custom?activity=a1');
	});

	it('waits for the stored documents before choosing the stage', () => {
		mockDocs.state = { data: [], loading: true, error: null };
		renderAt('/orgs/org-1/questions/q1?activity=a1');

		expect(screen.queryByTestId('landing')).toBeNull();
	});

	it('sends results to the results of the process', () => {
		renderAt('/orgs/org-1/questions/q1/results');

		expect(landing()).toBe('/orgs/org-1/processes/q1/results/q1');
	});

	it('keeps the surveyId parameter on results', () => {
		renderAt('/orgs/org-1/questions/q1/results?surveyId=sv1');

		expect(landing()).toBe('/orgs/org-1/processes/q1/results/q1?surveyId=sv1');
	});

	it('sends run/:aId to the run view and keeps the rate parameter', () => {
		renderAt('/orgs/org-1/questions/q1/run/a9?rate=1');

		expect(landing()).toBe('/orgs/org-1/processes/q1/run/a9?rate=1');
	});

	it('sends plan to the plan page', () => {
		renderAt('/orgs/org-1/questions/q1/plan');

		expect(landing()).toBe('/orgs/org-1/processes/q1/plan');
	});

	it('keeps the hash', () => {
		renderAt('/orgs/org-1/questions/q1#top');

		expect(landing()).toBe('/orgs/org-1/processes/q1#top');
	});

	it('sends an unknown section to the process rather than a dead end', () => {
		renderAt('/orgs/org-1/questions/q1/whatever');

		expect(landing()).toBe('/orgs/org-1/processes/q1');
	});
});
