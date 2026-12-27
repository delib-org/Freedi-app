import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { LanguagesEnum } from '@freedi/shared-i18n';
import { TranslationProvider } from '@freedi/shared-i18n/react';

const openAgoraClass = vi.fn();

vi.mock('@/db/agoraAdminFunctions', () => ({
	openAgoraClass: (...args: unknown[]) => openAgoraClass(...args),
}));
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' } }) }));
vi.mock('@/utils/logError', () => ({ logError: vi.fn() }));

import OpenClassModal from '../OpenClassModal';
import TeachThisClass from '../sections/TeachThisClass';

function show(node: React.ReactNode) {
	return render(
		<TranslationProvider initialLanguage={LanguagesEnum.en} storageKey="test-language">
			{node}
		</TranslationProvider>,
	);
}

describe('an admin teaches a class', () => {
	const onChanged = vi.fn();

	beforeEach(() => {
		openAgoraClass.mockReset();
		onChanged.mockReset();
	});
	afterEach(cleanup);

	const submitModal = (email = '') => {
		show(<OpenClassModal schoolId="s1" onClose={vi.fn()} />);
		fireEvent.change(screen.getByLabelText('Class name'), { target: { value: '9-2' } });
		if (email)
			fireEvent.change(screen.getByLabelText('Teacher email'), { target: { value: email } });
		fireEvent.click(screen.getByRole('button', { name: 'Create class' }));
	};

	it('opens a class as its teacher and links to Class', async () => {
		openAgoraClass.mockResolvedValue({ classId: 'c1', classCode: '123456', adminTeaches: true });
		submitModal();
		const link = await screen.findByRole('link', { name: 'Open in Class' });
		expect(link.getAttribute('href')).toMatch(/\/t$/);
		// The roster code is an Agora thing; Class students never use it.
		expect(screen.queryByText('123456')).toBeNull();
		expect(openAgoraClass).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'create', teachMyself: true }),
		);
	});

	it('says why the class is the admin’s when the email has no account', async () => {
		openAgoraClass.mockResolvedValue({
			classId: 'c1',
			classCode: '123456',
			teacherNotFound: true,
			adminTeaches: true,
		});
		submitModal('new@school.org');
		expect((await screen.findByRole('status')).textContent).toContain('new@school.org');
		expect(screen.getByText('9-2')).toBeTruthy();
	});

	it('joins a class they do not teach', async () => {
		openAgoraClass.mockResolvedValue({ classId: 'c1' });
		show(<TeachThisClass classId="c1" teacherIds={['other']} onChanged={onChanged} />);
		fireEvent.click(screen.getByRole('button', { name: 'Teach this class' }));
		await waitFor(() => expect(onChanged).toHaveBeenCalled());
		expect(openAgoraClass).toHaveBeenCalledWith({ action: 'teach', classId: 'c1' });
	});

	it('offers leaving only beside another teacher', () => {
		show(<TeachThisClass classId="c1" teacherIds={['me']} onChanged={onChanged} />);
		expect(screen.getByRole('link', { name: 'Open in Class' })).toBeTruthy();
		expect(screen.queryByRole('button')).toBeNull();
		cleanup();
		show(<TeachThisClass classId="c1" teacherIds={['me', 'other']} onChanged={onChanged} />);
		expect(screen.getByRole('button', { name: 'Stop teaching this class' })).toBeTruthy();
	});

	it('shows a failure', async () => {
		openAgoraClass.mockRejectedValue(new Error('no'));
		show(<TeachThisClass classId="c1" teacherIds={[]} onChanged={onChanged} />);
		fireEvent.click(screen.getByRole('button', { name: 'Teach this class' }));
		expect(await screen.findByRole('alert')).toBeTruthy();
		expect(onChanged).not.toHaveBeenCalled();
	});
});
