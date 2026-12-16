import { FC, ReactNode, Ref } from 'react';
import { Flipped } from 'react-flip-toolkit';
import clsx from 'clsx';
import { isResort } from './resortMotion';
import styles from './SuggestionCards.module.scss';

/** Cards in a re-sort leave one after another, so the reshuffle reads as motion. */
export const RESORT_STAGGER = 'resort';
export const RESORT_STAGGER_CONFIG = { [RESORT_STAGGER]: { speed: 0.7 } };

const LIFTING = styles['card-wrapper--lifting'];

function liftOnResort(element: HTMLElement, decision?: { previous?: unknown; current?: unknown }) {
	if (isResort(decision)) element.classList.add(LIFTING);
}

function settle(element: HTMLElement) {
	element.classList.remove(LIFTING);
}

interface ReorderSlotProps {
	id: string;
	isFocused: boolean;
	focusRef?: Ref<HTMLDivElement>;
	children: ReactNode;
}

/**
 * One card's place in a reorderable answer list. Glides to its new place when
 * the order changes; on a re-sort the reader asked for it also lifts while it
 * travels.
 */
const ReorderSlot: FC<ReorderSlotProps> = ({ id, isFocused, focusRef, children }) => (
	<Flipped flipId={id} stagger={RESORT_STAGGER} onStart={liftOnResort} onComplete={settle}>
		<div
			ref={focusRef}
			className={clsx(styles['card-wrapper'], isFocused && styles['card-wrapper--focused'])}
		>
			{children}
		</div>
	</Flipped>
);

export default ReorderSlot;
