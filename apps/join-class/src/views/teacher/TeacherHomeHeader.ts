import m from 'mithril';
import { BrandLogo } from '@/components/BrandLogo';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { getUserState, signOut } from '@/lib/user';

/** The top of the teacher's two doors: the logo, who is signed in, and the way out. */

function accountName(): string {
	const user = getUserState().user;

	return user?.displayName || user?.email || '';
}

async function handleSignOut(): Promise<void> {
	try {
		await signOut();
	} catch (err) {
		captureException(err, { operation: 'teacherHome.signOut' });
	}
	m.route.set('/');
}

export const TeacherHomeHeader: m.Component = {
	view() {
		const name = accountName();

		return m('header.teacher-home__header', [
			m(BrandLogo, { size: 40, className: 'teacher-home__logo' }),
			name ? m('p.teacher-home__account', t('teacher.account', { name })) : null,
			m(
				'button.btn.btn--tertiary.btn--small.teacher-home__signout',
				{ type: 'button', onclick: () => void handleSignOut() },
				t('teacher.signout'),
			),
		]);
	},
};
