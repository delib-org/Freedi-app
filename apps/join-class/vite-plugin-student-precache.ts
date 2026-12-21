import type { Plugin } from 'vite';
import type { OutputBundle, OutputChunk } from 'rollup';

/**
 * What a student's phone precaches: the student app, never the teacher's (S3).
 *
 * The service worker used to precache every built file, teacher screens included (100 files,
 * about 867 kB gzipped), in one burst on a school network. A chunk is kept only when some module
 * in it can be reached from `src/index.ts` WITHOUT going through a teacher route: the dynamic
 * `import('@/views/teacher/...')` edges of the entry are cut, everything else is followed, static
 * and dynamic. A teacher chunk, and the helper only teachers use, is then dropped by what it is,
 * not by its file name, so the teacher screens a later phase adds are left out with no change here.
 * They are still cached at run time the first time a teacher opens them (the CacheFirst rule in
 * vite.config.ts).
 *
 * Rollup knows the module graph at `generateBundle`; the workbox manifest is built later, in the
 * PWA plugin's own step, which reads `droppedFromPrecache()` through `manifestTransforms`.
 */

const TEACHER_VIEWS = '/src/views/teacher/';
const ENTRY_SUFFIX = '/src/index.ts';

let dropped = new Set<string>();

/** Built files (as workbox names them, relative to the output folder) that a student does not precache. */
export function droppedFromPrecache(): ReadonlySet<string> {
	return dropped;
}

/** The workbox `manifestTransforms` entry: take the dropped files out of the precache list. */
export function withoutTeacherChunks<T extends { url: string }>(entries: T[]): {
	manifest: T[];
	warnings: string[];
} {
	return { manifest: entries.filter((entry) => !dropped.has(entry.url)), warnings: [] };
}

export type ModuleGraph = {
	getModuleInfo: (id: string) => {
		importedIds: readonly string[];
		dynamicallyImportedIds: readonly string[];
	} | null;
};

export function studentModules(graph: ModuleGraph, entryId: string): Set<string> {
	const reached = new Set<string>([entryId]);
	const queue = [entryId];
	while (queue.length > 0) {
		const id = queue.pop() as string;
		const info = graph.getModuleInfo(id);
		if (!info) continue;
		const isEntry = id.endsWith(ENTRY_SUFFIX);
		const next = [
			...info.importedIds,
			...info.dynamicallyImportedIds.filter((target) => !(isEntry && target.includes(TEACHER_VIEWS))),
		];
		for (const target of next) {
			if (reached.has(target)) continue;
			reached.add(target);
			queue.push(target);
		}
	}

	return reached;
}

function chunksOf(bundle: OutputBundle): OutputChunk[] {
	return Object.values(bundle).filter((item): item is OutputChunk => item.type === 'chunk');
}

export function studentPrecache(): Plugin {
	return {
		name: 'join-class-student-precache',
		apply: 'build',
		generateBundle(_options, bundle) {
			const entryId = this.getModuleIds
				? [...this.getModuleIds()].find((id) => id.endsWith(ENTRY_SUFFIX))
				: undefined;
			if (!entryId) return;
			const reached = studentModules(this, entryId);
			const chunks = chunksOf(bundle);
			const keptCss = new Set<string>();
			const droppedChunks = new Set<string>();
			const droppedCss = new Set<string>();
			for (const chunk of chunks) {
				const css = [...(chunk.viteMetadata?.importedCss ?? [])];
				if (chunk.moduleIds.some((id) => reached.has(id))) {
					for (const file of css) keptCss.add(file);
				} else {
					droppedChunks.add(chunk.fileName);
					for (const file of css) droppedCss.add(file);
				}
			}
			dropped = new Set([
				...droppedChunks,
				...[...droppedCss].filter((file) => !keptCss.has(file)),
			]);
			console.info(
				`[student-precache] ${chunks.length - droppedChunks.size} chunks stay in the precache, ${droppedChunks.size} teacher-only chunks (and ${dropped.size - droppedChunks.size} stylesheets) are left out`,
			);
		},
	};
}
