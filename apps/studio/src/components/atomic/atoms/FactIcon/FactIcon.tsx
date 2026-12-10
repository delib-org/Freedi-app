import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import clsx from 'clsx';
import { UI } from './timing';

/**
 * FactIcon atom — a bare glyph that carries one fact (a tool, a source, a
 * mismatch) and explains it in a popup, over the shared `.tooltip` block and
 * `.fact-icon` (styles/atoms/_fact-icon.scss).
 *
 * Information, not a control: no fill, no edge, a help cursor. It is still
 * focusable, because the popup must open without a mouse: on hover after
 * 0.12s, on keyboard focus, and on long press. Escape closes it.
 */

export type FactIconPlacement = 'top' | 'bottom';

export interface FactIconProps {
	/** The glyph or icon node, hidden from assistive tech (the label carries the meaning). */
	glyph: React.ReactNode;
	/** Accessible name; also the popup text when `popup` is not given. Already translated. */
	label: string;
	/** Richer popup content than the label. */
	popup?: React.ReactNode;
	/** Shown as "×n" beside the glyph when above one (twelve sessions in a stage). */
	count?: number;
	placement?: FactIconPlacement;
	/** Body ink in place of the quiet meta ink. */
	strong?: boolean;
	className?: string;
}

const FactIcon: React.FC<FactIconProps> = ({
	glyph,
	label,
	popup,
	count,
	placement = 'top',
	strong = false,
	className,
}) => {
	const popupId = useId();
	const [open, setOpen] = useState(false);
	const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const clearTimers = useCallback(() => {
		if (hoverTimer.current) clearTimeout(hoverTimer.current);
		if (pressTimer.current) clearTimeout(pressTimer.current);
		hoverTimer.current = null;
		pressTimer.current = null;
	}, []);

	useEffect(() => clearTimers, [clearTimers]);

	const close = useCallback(() => {
		clearTimers();
		setOpen(false);
	}, [clearTimers]);

	const handleMouseEnter = () => {
		clearTimers();
		hoverTimer.current = setTimeout(() => setOpen(true), UI.POPUP_HOVER_DELAY_MS);
	};

	// Touch: a long press opens it. Mouse presses are plain clicks and do nothing.
	const handlePointerDown = (event: React.PointerEvent<HTMLSpanElement>) => {
		if (event.pointerType === 'mouse') return;
		clearTimers();
		pressTimer.current = setTimeout(() => setOpen(true), UI.POPUP_LONG_PRESS_MS);
	};

	const handleKeyDown = (event: React.KeyboardEvent<HTMLSpanElement>) => {
		if (event.key === 'Escape') close();
	};

	return (
		<span
			className={clsx(
				'tooltip',
				`tooltip--${placement}`,
				'fact-icon',
				strong && 'fact-icon--body',
				className,
			)}
			role="img"
			aria-label={label}
			aria-describedby={open ? popupId : undefined}
			tabIndex={0}
			onMouseEnter={handleMouseEnter}
			onMouseLeave={close}
			onFocus={() => setOpen(true)}
			onBlur={close}
			onPointerDown={handlePointerDown}
			onPointerUp={clearTimers}
			onPointerCancel={close}
			onKeyDown={handleKeyDown}
		>
			<span className="fact-icon__glyph" aria-hidden="true">
				{glyph}
			</span>
			{count !== undefined && count > 1 && (
				<span className="fact-icon__count" aria-hidden="true">
					×{count}
				</span>
			)}
			{open && (
				<span id={popupId} role="tooltip" className="tooltip__content">
					{popup ?? label}
					<span className="tooltip__arrow" aria-hidden="true" />
				</span>
			)}
		</span>
	);
};

export default FactIcon;
