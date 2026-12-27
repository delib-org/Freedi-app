import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ClassesTable from '../ClassesTable';
import TeachersTable from '../TeachersTable';

vi.mock('@freedi/shared-i18n/react', () => ({
	useTranslation: () => ({ t: (key: string) => key, currentLanguage: 'en' }),
}));
vi.mock('react-router-dom', () => ({
	Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock('../../agoraBase', () => ({ ADMIN_SCHOOLS_BASE: '/admin/schools' }));

afterEach(cleanup);

const headers = () => screen.getAllByRole('columnheader').map((cell) => cell.textContent);

describe('ClassesTable', () => {
	const rows = [
		{ classId: 'c2', name: 'B class', teacherIds: ['u1', 'hidden'] },
		{ classId: 'c1', name: 'A class', gradeLevel: '8', teacherIds: [] },
	];

	it('shows name, grade and teachers, and no game numbers', () => {
		render(
			<ClassesTable rows={rows} teacherNames={new Map([['u1', 'Dana']])} basePath="/schools" />,
		);

		expect(headers()).toEqual(['Class', 'Grade level', 'Teachers']);
		expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
			'/schools/classes/c1',
			'/schools/classes/c2',
		]);
		// A teacher the coordinator may not see is left out, not shown as an id.
		expect(screen.getByText('Dana')).toBeTruthy();
		expect(screen.queryByText(/hidden/)).toBeNull();
	});

	it("leaves the teachers column out of a teacher's own list", () => {
		render(<ClassesTable rows={rows} />);

		expect(headers()).toEqual(['Class', 'Grade level']);
		// Nothing to open: a teacher works with the class in WizCol Class.
		expect(screen.queryAllByRole('link')).toEqual([]);
	});
});

describe('TeachersTable', () => {
	it('lists teachers by name with their number of classes only', () => {
		render(
			<TeachersTable
				schoolId="s1"
				rows={[
					{ uid: 'u2', name: 'Yael', classCount: 1 },
					{ uid: 'u1', name: 'Dana', classCount: 3 },
				]}
			/>,
		);

		expect(headers()).toEqual(['Teacher', 'Classes']);
		expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
			'/admin/schools/teachers/s1/u1',
			'/admin/schools/teachers/s1/u2',
		]);
	});
});
