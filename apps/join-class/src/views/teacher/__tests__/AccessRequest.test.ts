// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const loadAccessStatus = vi.fn();
const loadLinkedSchool = vi.fn();
const submitAccess = vi.fn();
const withdrawAccess = vi.fn();
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key, isRTL: () => true }));
vi.mock('@/styles/teacher.scss', () => ({}));
vi.mock('@/styles/access-request.scss', () => ({}));
vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/store', () => ({ setFollowLessonLanguage: vi.fn() }));
vi.mock('@/views/Splash', () => ({ SplashLoader: { view: () => m('.splash') } }));
vi.mock('@/lib/user', () => ({
	getUserState: () => ({ user: { uid: 'u1', displayName: 'Dana Levi', email: 'd@s.org' } }),
	signOut: vi.fn(),
}));
vi.mock('@/lib/teacherAccess', async (original) => ({
	...(await original<typeof import('@/lib/teacherAccess')>()),
	loadAccessStatus: () => loadAccessStatus(),
	loadLinkedSchool: () => loadLinkedSchool(),
	submitAccess: (...args: unknown[]) => submitAccess(...args),
	withdrawAccess: (...args: unknown[]) => withdrawAccess(...args),
}));

import { AccessRequest } from '../AccessRequest';
import { mountSmoke, type Mounted } from '@/views/__tests__/mountSmoke';

const none = { approved: false, isAdmin: false, requests: [] };
const pending = {
	...none,
	requests: [{ requestId: 'r1', role: 'teacher', status: 'pending', schoolId: 's1', createdAt: 1 }],
};
const routeSet = vi.fn();
let mounted: Mounted | null = null;

async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 0));
	m.redraw.sync();
}

async function open(): Promise<HTMLElement> {
	mounted = mountSmoke(() => m(AccessRequest));
	await settle();

	return mounted.root;
}

function send(root: HTMLElement): Promise<void> {
	root
		.querySelector('form')
		?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

	return settle();
}

describe('AccessRequest', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		m.route.prefix = '';
		loadAccessStatus.mockResolvedValue(none);
		loadLinkedSchool.mockResolvedValue({ kind: 'found', name: 'Hadar', attached: false });
		submitAccess.mockResolvedValue(undefined);
		withdrawAccess.mockResolvedValue(undefined);
		vi.spyOn(m.route, 'set').mockImplementation(routeSet);
		vi.spyOn(m.route, 'get').mockReturnValue('/teach/request?school=s1');
		vi.spyOn(m.route, 'param').mockImplementation((() => 's1') as never);
	});

	afterEach(() => {
		mounted?.unmount();
		mounted = null;
		vi.restoreAllMocks();
	});

	it('sends the request for the linked school, then shows it waiting', async () => {
		const root = await open();
		expect(root.querySelector<HTMLInputElement>('#access-fullName')?.value).toBe('Dana Levi');
		expect(root.querySelector('#access-city')).toBeNull();
		loadAccessStatus.mockResolvedValue(pending);
		await send(root);
		expect(submitAccess).toHaveBeenCalledWith(
			expect.objectContaining({ fullName: 'Dana Levi' }),
			's1',
		);
		expect(root.textContent).toContain('access.pending_text');
	});

	it('withdraws only after a confirmation', async () => {
		loadAccessStatus.mockResolvedValue(pending);
		const root = await open();
		root.querySelector<HTMLElement>('[data-action=withdraw]')?.click();
		m.redraw.sync();
		expect(withdrawAccess).not.toHaveBeenCalled();
		loadAccessStatus.mockResolvedValue(none);
		root.querySelector<HTMLElement>('[data-action=withdraw-yes]')?.click();
		await settle();
		expect(withdrawAccess).toHaveBeenCalledWith('r1');
		expect(root.querySelector('form')).not.toBeNull();
	});

	it('takes a teacher already at the school home', async () => {
		loadLinkedSchool.mockResolvedValue({ kind: 'found', name: 'Hadar', attached: true });
		await open();
		expect(routeSet).toHaveBeenCalledWith('/t', undefined, { replace: true });
	});

	it('shows a retry instead of the form when the status cannot be read', async () => {
		loadAccessStatus.mockRejectedValue(new Error('offline'));
		const root = await open();
		expect(root.textContent).toContain('access.status_error');
		expect(root.querySelector('form')).toBeNull();
	});

	it('keeps the typed text when sending fails', async () => {
		submitAccess.mockRejectedValue(new Error('offline'));
		const root = await open();
		await send(root);
		expect(root.textContent).toContain('access.err_generic');
		expect(root.querySelector<HTMLInputElement>('#access-fullName')?.value).toBe('Dana Levi');
	});
});
