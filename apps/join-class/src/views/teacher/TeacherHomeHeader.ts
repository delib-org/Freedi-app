import m from 'mithril';
import { UpdateLine } from '@/components/UpdateLine';
import { WizColLockup } from '@/components/WizColLockup';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { getUserState, signOut } from '@/lib/user';
import { TeacherDoors, type DoorId } from './TeacherDoors';

/** The top of the teacher's two doors: the logo, the doors, who is signed in, and the way out. */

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

export interface TeacherHomeHeaderAttrs {
	current: DoorId;
}

export const TeacherHomeHeader: m.Component<TeacherHomeHeaderAttrs> = {
	view({ attrs }) {
		const name = accountName();

		return m('header.teacher-home__header', [
			m(
				m.route.Link,
				{ href: '/t', class: 'teacher-home__logo-link' },
				m(WizColLockup, { className: 'teacher-home__logo' }),
			),
			m(TeacherDoors, { current: attrs.current }),
			name ? m('p.teacher-home__account', t('teacher.account', { name })) : null,
			m(
				'button.btn.btn--tertiary.btn--small.teacher-home__signout',
				{ type: 'button', onclick: () => void handleSignOut() },
				t('teacher.signout'),
			),
			m(UpdateLine),
		]);
	},
};
