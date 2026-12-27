import m from 'mithril';
import { NEEDS_PART } from '@freedi/shared-types';
import '@/styles/student-frame.scss';
import '@/styles/student-c2.scss';
import '@/styles/needs/student.scss';
import '@/styles/needs/round.scss';
import '@/styles/needs/clock.scss';
import '@/styles/needs/questions.scss';
import '@/styles/needs/write.scss';
import '@/styles/needs/preview.scss';
import { Challenge } from '@/components/needs/Challenge';
import { SideSlider } from '@/components/SideSlider';
import { sideNamesOf } from '@/lib/classroom/classSettings';
import { clockText } from '@/lib/classroom/needsPlanTime';
import { isRTL, t } from '@/lib/i18n';
import { stepNameKey } from '@/lib/needs/gameState';
import { CHOOSE_THEN_TALK, partMarker } from '@/views/student/needs/partMarker';
import type { PhoneScreen, Preview, WallScreen } from './previewModel';

/**
 * The students' phone (and the big screen, when the step is about it) beside the editor. It is
 * drawn with the students' own markup, words and styles (styles/needs/preview.scss puts their
 * look inside this frame), and follows what the teacher types. A picture: nothing in it is
 * pressed or read out, one sentence names it.
 */

const PICKED_NEEDS = 3;
const FULL_SHARE = { '--share': '1' };
/** The slider rests in the middle: the preview takes no side. */
const MIDDLE = 0;

const lookUp = (): m.Vnode =>
	m('.needs-card', [
		m('p.needs-card__title', t('needs.look_up')),
		m('p.needs-card__body', t('needs.phones_rest')),
	]);

function side({ question, claimA, claimB }: Extract<PhoneScreen, { kind: 'side' }>): m.Children {
	const names = sideNamesOf();

	return [
		m('p.frame__instruction', { dir: 'auto' }, question.trim() || t('side.title')),
		m(SideSlider, {
			value: MIDDLE,
			plainMarks: true,
			disabled: true,
			nameA: names.a,
			nameB: names.b,
			claimA: claimA.trim(),
			claimB: claimB.trim(),
			onInput: () => undefined,
		}),
	];
}

function round({ words, speakSeconds }: Extract<PhoneScreen, { kind: 'round' }>): m.Children {
	return [
		partMarker(NEEDS_PART.round),
		m('p.frame__instruction', t(`needs.round.${words}`)),
		m('.needs-speaker.needs-speaker--mine', [
			m('p.needs-speaker__who', t('turn.answer_mine')),
			m('bdi.needs-speaker__digits', { dir: 'ltr' }, clockText(speakSeconds)),
			m('.needs-speaker__bar', m('span', { style: FULL_SHARE })),
			m('p.needs-speaker__line', t(`needs.round.${words}_prompt`)),
		]),
	];
}

/** The list one student chooses from; with nothing to choose, the field to write in. */
function choose({ questions, allowOwn }: Extract<PhoneScreen, { kind: 'choose' }>): m.Children {
	const hasList = questions.length > 0;

	return [
		m('p.frame__instruction', t(hasList ? 'turn.instr_pick' : 'question.add_own')),
		partMarker(NEEDS_PART.ask, CHOOSE_THEN_TALK),
		hasList
			? [
					m('p.needs-lead', t('needs.questions.lead')),
					m(
						'.needs-choices',
						questions.map((text) => m('.needs-choice', { dir: 'auto' }, text)),
					),
					allowOwn ? m('.needs-choice.needs-choice--own', `+ ${t('question.add_own')}`) : null,
				]
			: m('.needs-write', [
					m('p.needs-write__prompt', t('question.add_placeholder')),
					m('.needs-write__area'),
				]),
	];
}

function lines(keys: readonly string[]): m.Vnode {
	return m(
		'.needs-card',
		keys.map((key) => m('p.needs-card__title', { key }, t(key, { n: PICKED_NEEDS }))),
	);
}

function screen(phone: PhoneScreen): m.Children {
	if (phone.kind === 'side') return side(phone);
	if (phone.kind === 'round') return round(phone);
	if (phone.kind === 'choose') return choose(phone);

	return phone.kind === 'lines' ? lines(phone.lines) : lookUp();
}

function clock(seconds: number | null): m.Children {
	if (seconds === null) return null;

	return m('.needs-frame__status', [
		m('.needs-clock', [
			m('.needs-clock__line', [
				m('span.needs-clock__label', t('needs.clock.left')),
				m('bdi.needs-clock__digits', { dir: 'ltr' }, clockText(seconds)),
			]),
			m('.needs-clock__bar', m('span.needs-clock__fill', { style: FULL_SHARE })),
		]),
	]);
}

function renderPhone({ stepKey, challenge, seconds, phone }: Preview): m.Vnode {
	return m('.phone-preview', { dir: isRTL() ? 'rtl' : 'ltr', 'data-screen': phone.kind }, [
		m('.phone-preview__screen', [
			m('.frame.needs-frame', [
				m('.frame__header', m('p.frame__stage', t(stepNameKey(stepKey)))),
				challenge ? m(Challenge, { text: challenge }) : null,
				clock(seconds),
				m('.frame__content', screen(phone)),
			]),
		]),
	]);
}

function renderWall(wall: WallScreen): m.Vnode {
	if (wall.kind === 'question') {
		const text = wall.text.trim();

		return m('.wall-preview', { class: text === '' ? 'wall-preview--empty' : '' }, [
			m('p.wall-preview__text', { dir: 'auto' }, text || t('needsEditor.preview.no_question')),
		]);
	}

	return m('.wall-preview', { class: wall.ready ? '' : 'wall-preview--empty' }, [
		m('span.wall-preview__play'),
		m(
			'p.wall-preview__caption',
			{ dir: 'auto' },
			wall.ready ? wall.title.trim() : t('needsEditor.preview.no_video'),
		),
	]);
}

/** The words of the students' screens are a chunk of their own: nothing is drawn before they are here. */
export function renderPreview(preview: Preview, wordsReady: boolean): m.Vnode {
	return m('.needs-preview__picture', { inert: true, 'aria-hidden': 'true' }, [
		preview.wall
			? [m('p.needs-preview__label', t('needsEditor.preview.wall')), renderWall(preview.wall)]
			: null,
		preview.wall ? m('p.needs-preview__label', t('needsEditor.preview.phone')) : null,
		wordsReady ? renderPhone(preview) : null,
	]);
}
