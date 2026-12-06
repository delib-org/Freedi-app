jest.unmock('valibot'); // real schemas: the tool list is read from the picklist

import { ProcessToolSchema } from '../../studio/StudioProcess';
import { ACTIVITY_REGISTRY } from '../activityRegistry';
import { PROCESS_TOOL_REGISTRY } from '../processToolRegistry';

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
