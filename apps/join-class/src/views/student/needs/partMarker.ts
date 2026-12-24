import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import '@/styles/needs/round.scss';
import { t } from '@/lib/i18n';

/** Where steps 5 and 7 stand: the round, then writing. */
export function partMarker(partKey: string | undefined): m.Vnode {
	const part = (key: string, label: string): m.Vnode =>
		m('li.needs-parts__part', { 'aria-current': key === partKey ? 'step' : undefined }, t(label));

	return m('ol.needs-parts', [
		part(NEEDS_PART.round, 'needs.part.round'),
		part(NEEDS_PART.write, 'needs.part.write'),
	]);
}
