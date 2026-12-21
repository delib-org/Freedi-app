import { describe, expect, it, vi } from 'vitest';
import type { GameSection } from '@/lib/planTree';

vi.mock('@/lib/i18n', () => ({ t: (key: string): string => key, getLang: () => 'he' }));
vi.mock('../ArchiveControl', () => ({ renderArchive: vi.fn() }));
vi.mock('../ClassForm', () => ({ ClassForm: {} }));
vi.mock('../classFormState', () => ({
	isClassFormOpen: () => false,
	openClassForm: vi.fn(),
}));
vi.mock('../LessonRow', () => ({ renderLessonRow: vi.fn() }));

import { isFolded, sameName } from '../planSections';

const section = (gameId: string): GameSection => ({ gameId, title: gameId }) as GameSection;

describe('isFolded', () => {
	it('a plan with one game shows no game card', () => {
		expect(isFolded([section('g1')], 0)).toBe(true);
	});

	it('two games or more keep their cards', () => {
		expect(isFolded([section('g1'), section('g2')], 0)).toBe(false);
	});

	it('the page does not change shape under a game just archived here', () => {
		expect(isFolded([section('g1')], 1)).toBe(false);
	});

	it('a plan with no game has nothing to fold', () => {
		expect(isFolded([], 0)).toBe(false);
	});
});

describe('sameName', () => {
	it('ignores spaces and letter case', () => {
		expect(sameName(' בריונות ', 'בריונות')).toBe(true);
		expect(sameName('Online  Bullying', 'online bullying')).toBe(true);
	});

	it('tells different names apart', () => {
		expect(sameName('בריונות ברשת', 'לדווח או לשתוק?')).toBe(false);
	});
});
