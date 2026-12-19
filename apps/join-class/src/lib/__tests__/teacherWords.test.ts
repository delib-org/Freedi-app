import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import teacherHe from '@/lib/locales/teacher/teacher-he';

/**
 * Teacher words live in chunks of their own (lib/locales/teacher), fetched by
 * the first teacher screen. A student screen that used one would show its raw
 * key, so the second block walks every file a student can load.
 */

vi.mock('@/lib/deferWork', () => ({ afterLoad: (): void => undefined }));

vi.hoisted(() => {
	globalThis.requestAnimationFrame = (callback: FrameRequestCallback): number => {
		setTimeout(() => callback(0), 0);

		return 0;
	};
});

const TEACHER_KEY = 'plan.title_game';

describe('loadTeacherWords', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.stubGlobal('window', {
			location: { search: '' },
			setTimeout: (fn: () => void) => setTimeout(fn, 1000),
		});
		vi.stubGlobal('document', { documentElement: { dir: '', lang: '' } });
		vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('brings the teacher words only when a teacher screen asks', async () => {
		const i18n = await import('../i18n');
		await i18n.initI18n();
		expect(i18n.t(TEACHER_KEY)).toBe(TEACHER_KEY);

		await i18n.loadTeacherWords();
		expect(i18n.t(TEACHER_KEY)).toBe(teacherHe[TEACHER_KEY]);
	});

	it('brings the teacher words of a language chosen later too', async () => {
		const i18n = await import('../i18n');
		await i18n.initI18n();
		await i18n.loadTeacherWords();
		i18n.setLang('es');
		await vi.waitFor(() => expect(i18n.getLang()).toBe('es'));

		const { default: teacherEs } = await import('@/lib/locales/teacher/teacher-es');
		expect(i18n.t(TEACHER_KEY)).toBe(teacherEs[TEACHER_KEY]);
	});
});

const SRC = path.resolve(__dirname, '../..');
const ENTRY = path.join(SRC, 'index.ts');

function resolveImport(from: string, specifier: string): string | undefined {
	const base = specifier.startsWith('@/')
		? path.join(SRC, specifier.slice(2))
		: path.resolve(path.dirname(from), specifier);

	return [base, `${base}.ts`, `${base}/index.ts`].find(
		(file) => file.endsWith('.ts') && existsSync(file) && statSync(file).isFile(),
	);
}

/** Source of every file reachable from the entry without opening a teacher route. */
function studentSources(): Map<string, string> {
	const sources = new Map<string, string>();
	const queue = [ENTRY];
	for (let file = queue.pop(); file; file = queue.pop()) {
		if (sources.has(file) || file.includes('/lib/locales/')) continue;
		const source = readFileSync(file, 'utf8')
			.replace(/\/\*[\s\S]*?\*\//g, '')
			.replace(/^\s*\/\/.*$/gm, '');
		sources.set(file, source);
		for (const [, specifier] of source.matchAll(
			/(?:from\s+|import\s*\(?\s*)['"]([@.][^'"]+)['"]/g,
		)) {
			if (file === ENTRY && specifier.startsWith('@/views/teacher/')) continue;
			const next = resolveImport(file, specifier);
			if (next) queue.push(next);
		}
	}

	return sources;
}

describe('student screens', () => {
	it('use no word that only teachers download', () => {
		const sources = studentSources();
		expect(sources.size).toBeGreaterThan(100);

		const misused: string[] = [];
		for (const [file, source] of sources) {
			const prefixes = [...source.matchAll(/`([a-z]\w*\.[\w.]*)\$\{/g)].map((match) => match[1]);
			for (const key of Object.keys(teacherHe)) {
				const used =
					source.includes(`'${key}'`) || prefixes.some((prefix) => key.startsWith(prefix));
				if (used) misused.push(`${path.relative(SRC, file)}: ${key}`);
			}
		}
		expect(misused).toEqual([]);
	});
});
