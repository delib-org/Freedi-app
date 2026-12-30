import m from 'mithril';
import { t } from '@/lib/i18n';

/** The question and the waiting line of a return, shared by the name form and the late path. */

export function choice(
	label: string,
	testId: string,
	onclick: () => void,
	kind: 'primary' | 'secondary',
	busy = false,
): m.Vnode {
	return m(
		`button.btn.btn--${kind}.name-gate__action`,
		{ type: 'button', 'data-testid': testId, disabled: busy, onclick },
		label,
	);
}

export function returnBlock(
	text: string,
	testId: string,
	actions: m.Children,
	failed = false,
): m.Vnode {
	return m('section.name-gate', { 'data-testid': testId }, [
		m('p.name-gate__question', { role: 'status', dir: 'auto' }, text),
		m('div.name-gate__actions', actions),
		failed ? m('p.name-entry__error', { role: 'alert' }, t('opening.name_failed')) : null,
	]);
}

/** Waiting for the teacher, or told that the request was not confirmed. */
export function returnWait(isDenied: boolean, onOther: () => void): m.Vnode {
	return returnBlock(
		t(isDenied ? 'opening.name_claim.denied' : 'opening.name_claim.waiting'),
		isDenied ? 'return-denied' : 'return-waiting',
		choice(
			t('opening.name_taken.no'),
			'return-other',
			onOther,
			isDenied ? 'primary' : 'secondary',
		),
	);
}
