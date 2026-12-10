jest.unmock('valibot'); // real schemas: the tool list is read from the picklist

import { ProcessToolSchema } from '../../studio/StudioProcess';
import { ACTIVITY_REGISTRY } from '../activityRegistry';
import type { Statement } from '../../statement/StatementTypes';
import { PROCESS_TOOL_REGISTRY, acceptToolHint } from '../processToolRegistry';

describe('PROCESS_TOOL_REGISTRY', () => {
	it('has one entry per tool, keyed by its own name', () => {
		const tools = Object.keys(PROCESS_TOOL_REGISTRY);

		expect(tools.sort()).toEqual([...ProcessToolSchema.options].sort());
		for (const tool of tools) {
			expect(PROCESS_TOOL_REGISTRY[tool as keyof typeof PROCESS_TOOL_REGISTRY].tool).toBe(tool);
		}
	});

	it('lets only Mass Consensus hold a survey, only Tables a registration, outside nothing', () => {
		expect(PROCESS_TOOL_REGISTRY.massConsensus.refKinds).toEqual(['statement', 'survey']);
		expect(PROCESS_TOOL_REGISTRY.tables.refKinds).toEqual(['tableAssignment']);
		expect(PROCESS_TOOL_REGISTRY.outside.refKinds).toEqual([]);
		expect(PROCESS_TOOL_REGISTRY.sign.refKinds).toEqual(['statement']);
	});

	it('leaves the activity registry alone', () => {
		expect(Object.keys(ACTIVITY_REGISTRY)).not.toContain('tables');
		expect(Object.keys(ACTIVITY_REGISTRY)).not.toContain('class');
	});
});

describe('acceptToolHint', () => {
	const plain = { statementId: 's', statement: 'x' } as Statement;
	const lesson = {
		statementId: 'l',
		statement: 'x',
		statementSettings: { lessonPlan: { steps: [] } },
	} as unknown as Statement;
	const doc = { statementId: 'd', statement: 'x', isDocument: true } as Statement;

	it('accepts join / main / massConsensus for a plain statement', () => {
		expect(acceptToolHint('join', 'statement', plain)).toBe('join');
		expect(acceptToolHint('main', 'statement', plain)).toBe('main');
		expect(acceptToolHint('massConsensus', 'statement', plain)).toBe('massConsensus');
	});

	it('rejects class for a non-lesson and sign for a non-document', () => {
		expect(acceptToolHint('class', 'statement', plain)).toBeUndefined();
		expect(acceptToolHint('sign', 'statement', plain)).toBeUndefined();
		expect(acceptToolHint('class', 'statement', lesson)).toBe('class');
		expect(acceptToolHint('sign', 'statement', doc)).toBe('sign');
	});

	it('rejects a hint over a lesson or document, and a kind the tool cannot hold', () => {
		expect(acceptToolHint('join', 'statement', lesson)).toBeUndefined();
		expect(acceptToolHint('main', 'statement', doc)).toBeUndefined();
		expect(acceptToolHint('tables', 'statement', plain)).toBeUndefined();
		expect(acceptToolHint('join', 'survey', null)).toBeUndefined();
		expect(acceptToolHint('tables', 'tableAssignment', null)).toBe('tables');
		expect(acceptToolHint(null, 'statement', plain)).toBeUndefined();
	});
});
