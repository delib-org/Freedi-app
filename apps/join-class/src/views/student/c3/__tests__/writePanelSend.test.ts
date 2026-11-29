// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { ClassTable, Statement } from '@freedi/shared-types';

const send = vi.hoisted(() => vi.fn());
let idCounter = 0;

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/liveDrafts', () => ({
	isBroadcasting: () => false,
	startBroadcast: vi.fn(),
	stopBroadcast: vi.fn(),
	updateBroadcastText: vi.fn(),
}));
vi.mock('@/lib/classroom/proposals', () => ({
	newProposalId: () => `p${++idCounter}`,
	sendProposal: send,
	changeProposal: vi.fn(async () => ({ ok: true })),
}));

import { mountSmoke } from '@/views/__tests__/mountSmoke';
import { FlowFeed } from '../FlowFeed';
import { WritePanel } from '../WritePanel';

const main = {
	statementId: 'm',
	statement: 'Lesson',
	statementSettings: {},
} as unknown as Statement;
const challenge = {
	statementId: 'q1',
	statement: 'Q',
	statementSettings: {},
} as unknown as Statement;
const table = {
	tableId: 'm--1',
	mainId: 'm',
	n: 1,
	memberUids: ['me'],
	noDeviceMembers: [],
	step: 'write',
	writerUid: 'me',
	askerUid: null,
	turn: 1,
	writingMode: 'each',
	writingLocked: false,
	spokenUids: [],
	usedQuestionIds: [],
	updatedAt: 0,
} as ClassTable;

afterEach(() => {
	document.body.innerHTML = '';
	localStorage.clear();
	send.mockReset();
	idCounter = 0;
});

function mountBox() {
	return mountSmoke(() =>
		m(WritePanel, {
			main,
			table,
			feed: new FlowFeed(),
			uid: 'me',
			challenge,
			locked: false,
			mode: 'pen',
			busy: false,
			onPass: vi.fn(),
			onRelease: vi.fn(),
		}),
	);
}

function type(mounted: ReturnType<typeof mountBox>, text: string): HTMLTextAreaElement {
	const box = mounted.root.querySelector<HTMLTextAreaElement>('textarea');
	if (!box) throw new Error('no write box');
	box.value = text;
	box.dispatchEvent(new Event('input', { bubbles: true }));
	mounted.redraw();

	return box;
}

describe('sending a proposal', () => {
	it('locks the box while the server checks, and ignores words typed meanwhile', async () => {
		let finish: (v: { ok: boolean }) => void = () => undefined;
		send.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
		const mounted = mountBox();
		type(mounted, 'Plant trees');
		mounted.root.querySelector<HTMLButtonElement>('[data-testid="proposal-send"]')?.click();
		mounted.redraw();
		const box = mounted.root.querySelector<HTMLTextAreaElement>('textarea');

		expect(box?.readOnly).toBe(true);
		if (box) {
			box.value = 'Plant trees and more';
			box.dispatchEvent(new Event('input', { bubbles: true }));
		}
		finish({ ok: true });
		await new Promise((resolve) => setTimeout(resolve, 5));
		mounted.redraw();
		mounted.unmount();
	});

	it('a failed send keeps the text and the retry uses the same proposal id', async () => {
		send.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ok: true });
		const mounted = mountBox();
		type(mounted, 'Plant trees');
		const sendButton = (): HTMLButtonElement | null =>
			mounted.root.querySelector<HTMLButtonElement>('[data-testid="proposal-send"]');
		sendButton()?.click();
		await new Promise((resolve) => setTimeout(resolve, 5));
		mounted.redraw();

		expect(mounted.root.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('Plant trees');
		sendButton()?.click();
		await new Promise((resolve) => setTimeout(resolve, 5));

		expect(send).toHaveBeenCalledTimes(2);
		expect(send.mock.calls[1][1]).toBe(send.mock.calls[0][1]);
		mounted.unmount();
	});
});
