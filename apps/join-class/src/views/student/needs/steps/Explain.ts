import m from 'mithril';
import '@/styles/needs/round.scss';
import { t } from '@/lib/i18n';
import { paragraphsOf } from '@/lib/needs/paragraphs';
import { NeedsFrame } from '../NeedsFrame';
import type { NeedsStepAttrs } from '../stepScreen';

/** "Need or solution?": half a minute before the needs round. The stage says the same. */
export const Explain: m.Component<NeedsStepAttrs> = {
	view({ attrs: { game } }) {
		return m(NeedsFrame, { game, instruction: t('needs.explain.title') }, [
			m('section.needs-explain', { 'data-testid': 'needs-explain' }, [
				m('p.needs-explain__body', t('needs.explain.body')),
				paragraphsOf(t('needs.explain.example')).map((line) => m('p.needs-explain__example', line)),
			]),
		]);
	},
};
