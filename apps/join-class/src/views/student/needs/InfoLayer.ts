import m from 'mithril';
import type { ClassNeedsGame, Statement } from '@freedi/shared-types';
import '@/styles/student-c3-rate.scss';
import '@/styles/night/c3.scss';
import '@/styles/needs/info.scss';
import { IntroText, blocksFromPlainText } from '@/components/IntroText';
import { IntroVideoRows } from '@/components/IntroVideoRows';
import { fetchIntroBlocks } from '@/lib/classroom/introData';
import type { IntroBlock } from '@/lib/classroom/introText';
import { introVideosOf } from '@/lib/classroom/introVideos';
import { t } from '@/lib/i18n';
import { challengeOf } from '@/lib/needs/gameState';
import { closeInfo } from '@/lib/needs/infoLayer';
import { captureException } from '@/lib/sentry';
import { Sheet } from '../c3/Sheet';
import { priorityList } from './priorityList';

/**
 * What the class works on, to read again while working: the question, the story, the videos and,
 * once they exist, the class's needs. It lies over the work screen, which stays as it is under it,
 * so nothing typed is lost and the pen stays in the hand that holds it.
 */

export interface InfoLayerAttrs {
	game: ClassNeedsGame;
	main: Statement | null;
}

interface InfoState {
	/** The formatted story; null until it is read, or when it could not be. */
	blocks: IntroBlock[] | null;
	openId: string | null;
	failedIds: Set<string>;
	alive: boolean;
}

const descriptionOf = (main: Statement | null): string => (main?.description ?? '').trim();

async function readStory(state: InfoState, mainId: string): Promise<void> {
	try {
		const blocks = await fetchIntroBlocks(mainId);
		if (!state.alive) return;
		state.blocks = blocks;
		m.redraw();
	} catch (error) {
		// The plain text stays on the screen.
		captureException(error, { operation: 'needs.readStory', mainId });
	}
}

function story(state: InfoState, main: Statement | null): m.Children {
	const description = descriptionOf(main);
	const blocks = state.blocks?.length ? state.blocks : blocksFromPlainText(description);

	return m(IntroText, { blocks, size: 'phone' });
}

function videos(state: InfoState, main: Statement | null): m.Children {
	const found = introVideosOf(main);
	if (found.length === 0) return null;

	return m(IntroVideoRows, {
		videos: found,
		liveId: null,
		openId: state.openId,
		failedIds: state.failedIds,
		onOpen: (id: string) => {
			state.openId = id;
		},
		onFailed: (id: string) => {
			state.failedIds.add(id);
			if (state.openId === id) state.openId = null;
		},
	});
}

export const InfoLayer: m.Component<InfoLayerAttrs, InfoState> = {
	oninit({ attrs: { main }, state }) {
		Object.assign(state, { blocks: null, openId: null, failedIds: new Set(), alive: true });
		if (main && descriptionOf(main)) void readStory(state, main.statementId);
	},
	onremove({ state }) {
		state.alive = false;
	},
	view({ attrs: { game, main }, state }) {
		return m(
			Sheet,
			{ title: t('needs.info.open'), closeText: t('needs.info.back'), onClose: closeInfo },
			m('.needs-info', { 'data-testid': 'needs-info' }, [
				m('p.needs-info__question', { dir: 'auto' }, challengeOf(game)),
				story(state, main),
				videos(state, main),
				priorityList({ needs: game.needs }),
			]),
		);
	},
};
