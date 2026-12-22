import m from 'mithril';
import { t } from '@/lib/i18n';
import { renderVideos } from '../PlanIntro';
import { videoRows } from '../planIntroController';
import { stepFrame } from './stepFrame';

/** Step 3, "סרטון": the video that opens the game, and a second one for who wants it. */

export const NEEDS_VIDEOS_MAX = 2;

function addLabel(): m.Children {
	const isFirst = videoRows().length === 0;

	return [
		m('span.needs-videos__play', { 'aria-hidden': 'true' }),
		m('span.plan__add-label', t(isFirst ? 'needsEditor.video.add' : 'needsEditor.video.second')),
		m('span.needs-videos__hint', t(isFirst ? 'needsEditor.video.from' : 'needsEditor.optional')),
	];
}

export function renderVideoStep(): m.Children {
	return stepFrame(t('needsEditor.video.title'), t('needsEditor.video.lead'), [
		m(
			'.needs-videos',
			renderVideos({ max: NEEDS_VIDEOS_MAX, heading: null, addLabel: addLabel() }),
		),
		videoRows().length === 0 ? m('p.needs-editor__aside', t('needsEditor.video.later')) : null,
	]);
}
