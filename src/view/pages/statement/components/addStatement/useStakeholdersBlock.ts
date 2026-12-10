import { useState } from 'react';
import { Role, Statement } from '@freedi/shared-types';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { useAuthentication } from '@/controllers/hooks/useAuthentication';
import {
	statementSelector,
	statementSubscriptionSelector,
} from '@/redux/statements/statementsSlice';
import {
	resolveInheritedStakeholders,
	type InheritedStakeholders,
} from '@/helpers/stakeholderInheritance';
import {
	EMPTY_STAKEHOLDERS_DRAFT,
	setOverride,
	stakeholderCountToStore,
	toggleChoice,
	type StakeholdersChoice,
	type StakeholdersDraft,
} from './stakeholdersDraft';

export interface StakeholdersBlockModel {
	/** A1: only someone creating at top, or under something they host, is asked. */
	canSet: boolean;
	inherited: InheritedStakeholders;
	draft: StakeholdersDraft;
	/** What to write with the new statement; undefined writes nothing. */
	count: number | undefined;
	toggleChoice: (choice: Exclude<StakeholdersChoice, null>) => void;
	setOverride: (isOverride: boolean) => void;
	setCountText: (countText: string) => void;
}

const NOTHING_INHERITED: InheritedStakeholders = { count: undefined, isFromGroup: false };

/**
 * State of the stakeholders block for a question about to be created under
 * `parent` ('top' also stands for a space that does not exist yet). The draft
 * outlives a change of parent, so a typed number is kept (A5).
 */
export function useStakeholdersBlock(parent: Statement | 'top'): StakeholdersBlockModel {
	const { user } = useAuthentication();
	const parentStatement = parent === 'top' ? undefined : parent;
	const top = useAppSelector(statementSelector(parentStatement?.topParentId));
	const subscription = useAppSelector(statementSubscriptionSelector(parentStatement?.statementId));
	const [draft, setDraft] = useState<StakeholdersDraft>(EMPTY_STAKEHOLDERS_DRAFT);

	const isHost =
		subscription?.role === Role.admin ||
		subscription?.role === Role.creator ||
		(!!user?.uid && parentStatement?.creatorId === user.uid);
	const inherited = parentStatement
		? resolveInheritedStakeholders(parentStatement, top)
		: NOTHING_INHERITED;

	return {
		canSet: !parentStatement || isHost,
		inherited,
		draft,
		count: stakeholderCountToStore(draft, inherited.count),
		toggleChoice: (choice) => setDraft((current) => toggleChoice(current, choice)),
		setOverride: (isOverride) =>
			setDraft((current) => setOverride(current, isOverride, inherited.count)),
		setCountText: (countText) => setDraft((current) => ({ ...current, countText })),
	};
}
