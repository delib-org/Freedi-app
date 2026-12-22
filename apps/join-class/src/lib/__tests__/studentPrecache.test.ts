import { describe, expect, it } from 'vitest';
import { studentModules, withoutTeacherChunks } from '../../../vite-plugin-student-precache';
import type { ModuleGraph } from '../../../vite-plugin-student-precache';

const ENTRY = '/app/src/index.ts';
const TEACHER_CONSOLE = '/app/src/views/teacher/TeacherConsole.ts';

function graphOf(edges: Record<string, { static?: string[]; dynamic?: string[] }>): ModuleGraph {
	return {
		getModuleInfo: (id) =>
			edges[id]
				? {
						importedIds: edges[id].static ?? [],
						dynamicallyImportedIds: edges[id].dynamic ?? [],
					}
				: null,
	};
}

describe('what a student precaches', () => {
	const graph = graphOf({
		[ENTRY]: {
			static: ['/app/src/views/MainHub.ts'],
			dynamic: [TEACHER_CONSOLE, '/app/src/components/feedback/mountFeedback.ts'],
		},
		'/app/src/views/MainHub.ts': { dynamic: ['/app/src/views/student/c3/bodies.ts'] },
		[TEACHER_CONSOLE]: { static: ['/app/src/lib/teacherOnlyHelper.ts'] },
	});

	it('follows static and dynamic imports from the entry', () => {
		const reached = studentModules(graph, ENTRY);

		expect(reached.has('/app/src/views/MainHub.ts')).toBe(true);
		expect(reached.has('/app/src/views/student/c3/bodies.ts')).toBe(true);
		expect(reached.has('/app/src/components/feedback/mountFeedback.ts')).toBe(true);
	});

	it("cuts the entry's dynamic imports of teacher screens, and what only they use", () => {
		const reached = studentModules(graph, ENTRY);

		expect(reached.has(TEACHER_CONSOLE)).toBe(false);
		expect(reached.has('/app/src/lib/teacherOnlyHelper.ts')).toBe(false);
	});

	it('keeps a helper that a student screen shares with the teacher', () => {
		const shared = graphOf({
			[ENTRY]: { static: ['/app/src/views/MainHub.ts'], dynamic: [TEACHER_CONSOLE] },
			'/app/src/views/MainHub.ts': { static: ['/app/src/lib/shared.ts'] },
			[TEACHER_CONSOLE]: { static: ['/app/src/lib/shared.ts'] },
		});

		expect(studentModules(shared, ENTRY).has('/app/src/lib/shared.ts')).toBe(true);
	});

	it('leaves the workbox manifest alone when nothing is dropped', () => {
		const entries = [{ url: 'assets/index-a.js' }, { url: 'assets/TeacherConsole-b.js' }];

		expect(withoutTeacherChunks(entries).manifest).toHaveLength(2);
	});
});
