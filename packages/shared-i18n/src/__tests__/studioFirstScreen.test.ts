/**
 * Studio's sign-in and first screens (docs/ia/studio-first-screen.md): every
 * text exists in all 7 languages, and the id-style `process.*` keys are words
 * in English too, not the key itself.
 */

import { ar, de, en, es, fa, he, nl } from '../languages';

type Dictionary = Record<string, string>;

const ALL: Record<string, Dictionary> = { ar, de, en, es, fa, he, nl };
const TRANSLATED = Object.entries(ALL).filter(([code]) => code !== 'en');

const FIRST_SCREEN_KEYS = [
	'Plan a participation process and lead it, stage by stage.',
	'For people who lead a community or an organization.',
	'Sign in to accept your invitation',
	'Use the email address the invitation was sent to.',
	'What is a process?',
	'A process has one goal, and stages that lead to it. Each stage has activities, like a survey or a live session.',
	'For example',
	'Agreed pool rules',
	'Crowd survey',
	'Live session',
	'Activities',
	'Choose a process to see its stages.',
	'AI suggests the stages, and you decide.',
	'Choose an organization to see its processes.',
	'Your own events, outside any organization. Each event keeps its activities in one place.',
];

describe('Studio first screens', () => {
	it.each(TRANSLATED)('are translated in %s', (_code, dictionary) => {
		const missing = FIRST_SCREEN_KEYS.filter((key) => !dictionary[key] || dictionary[key] === key);

		expect(missing).toEqual([]);
	});

	it.each(Object.entries(ALL))('show words, not `process.*` keys, in %s', (_code, dictionary) => {
		const processKeys = Object.keys(dictionary).filter((key) =>
			/^process\.(status|purpose|stageState)\./.test(key),
		);

		expect(processKeys).toHaveLength(14);
		expect(processKeys.filter((key) => dictionary[key] === key)).toEqual([]);
	});
});
