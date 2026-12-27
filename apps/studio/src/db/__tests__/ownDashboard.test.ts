import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useOwnDashboard } from '../agoraTeacher';

const call = vi.fn();
vi.mock('firebase/functions', () => ({ httpsCallable: () => call }));
vi.mock('firebase/auth', () => ({ onAuthStateChanged: () => () => undefined }));
vi.mock('@/firebase', () => ({ auth: {}, functions: {} }));

describe('useOwnDashboard', () => {
	it('is loading from the very render it is switched on, so nobody acts on a missing answer', async () => {
		const dashboard = { classes: [], schools: [{ schoolId: 's1', name: 'S' }] };
		call.mockResolvedValue({ data: dashboard });
		const seen: Array<{ enabled: boolean; loading: boolean; hasData: boolean }> = [];
		const { rerender, result } = renderHook(
			({ enabled }: { enabled: boolean }) => {
				const state = useOwnDashboard(enabled);
				seen.push({ enabled, loading: state.loading, hasData: state.data !== null });

				return state;
			},
			{ initialProps: { enabled: false } },
		);
		expect(result.current.loading).toBe(false);

		act(() => rerender({ enabled: true }));
		await waitFor(() => expect(result.current.data).toEqual(dashboard));

		expect(result.current.loading).toBe(false);
		expect(seen.filter((s) => s.enabled && !s.loading && !s.hasData)).toEqual([]);
	});
});
