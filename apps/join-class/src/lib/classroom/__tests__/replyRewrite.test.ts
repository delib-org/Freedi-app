import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Statement } from '@freedi/shared-types';
import { canImproveFromReply, updatedAfterReply } from '../replyLogic';
import { clearPinnedReply, improveFromReplies, replyUi, resetReplyUi } from '../replyUi';

vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));

const OWNER = 'owner';
const MATE = 'mate';

function statement(id: string, over: Partial<Statement> = {}): Statement {
	return {
		statementId: id,
		statement: `text ${id}`,
		statementType: 'statement',
		parentId: 'q',
		topParentId: 'main',
		creatorId: OWNER,
		creator: { uid: OWNER, displayName: 'Dana' },
		createdAt: 100,
		lastUpdate: 100,
		consensus: 0,
		...over,
	} as Statement;
}

function reply(over: Partial<Statement> = {}): Statement {
	return statement('r1', {
		parentId: 'p1',
		creatorId: MATE,
		createdAt: 200,
		classReply: { role: 'class', proposalCreatorId: OWNER },
		...over,
	});
}

const proposal = statement('p1');

afterEach(() => resetReplyUi());

describe('canImproveFromReply', () => {
	it('is offered to the owner under a comment by somebody else', () => {
		expect(canImproveFromReply(reply(), proposal, OWNER, false)).toBe(true);
	});

	it('is never offered to a non-owner', () => {
		expect(canImproveFromReply(reply(), proposal, MATE, false)).toBe(false);
		expect(canImproveFromReply(reply(), proposal, 'other', false)).toBe(false);
	});

	it("is not offered under the owner's own reply, a hidden reply or a frozen ballot", () => {
		expect(canImproveFromReply(reply({ creatorId: OWNER }), proposal, OWNER, false)).toBe(false);
		expect(canImproveFromReply(reply({ hide: true }), proposal, OWNER, false)).toBe(false);
		expect(canImproveFromReply(reply(), proposal, OWNER, true)).toBe(false);
	});

	it('is not offered on a statement that is not a reply', () => {
		expect(canImproveFromReply(reply({ classReply: undefined }), proposal, OWNER, false)).toBe(
			false,
		);
	});
});

describe('updatedAfterReply', () => {
	it('shows to the commenter once the text changed after the comment', () => {
		const edited = statement('p1', { classEditedAt: 300 });
		expect(updatedAfterReply(reply(), edited, MATE)).toBe(true);
	});

	it('does not show when the edit came before the comment or never happened', () => {
		expect(updatedAfterReply(reply(), statement('p1', { classEditedAt: 150 }), MATE)).toBe(false);
		expect(updatedAfterReply(reply(), proposal, MATE)).toBe(false);
	});

	it('is not fooled by a rating moving lastUpdate', () => {
		expect(updatedAfterReply(reply(), statement('p1', { lastUpdate: 900 }), MATE)).toBe(false);
	});

	it("shows only on the viewer's own comment, never to the owner", () => {
		const edited = statement('p1', { classEditedAt: 300 });
		expect(updatedAfterReply(reply(), edited, 'other')).toBe(false);
		expect(updatedAfterReply(reply(), edited, OWNER)).toBe(false);
	});
});

describe('the pinned comment', () => {
	it('pins the chosen comment on the open proposal and opens the edit box', () => {
		const improve = vi.fn();
		replyUi.improve = improve;
		replyUi.open = { proposal };
		const comment = reply();
		improveFromReplies(comment);
		expect(improve).toHaveBeenCalledWith('p1');
		expect(replyUi.pinned).toEqual({ proposalId: 'p1', reply: comment });
		expect(replyUi.open).toBeNull();
	});

	it('pins nothing without a comment, and clears on demand', () => {
		replyUi.improve = vi.fn();
		replyUi.open = { proposal };
		improveFromReplies();
		expect(replyUi.pinned).toBeNull();
		replyUi.pinned = { proposalId: 'p1', reply: reply() };
		clearPinnedReply();
		expect(replyUi.pinned).toBeNull();
	});
});
