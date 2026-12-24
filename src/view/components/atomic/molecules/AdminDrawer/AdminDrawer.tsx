import { FC, ReactNode, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { X } from 'lucide-react';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';
import { clampHandleY, useDraggableHandle } from './useDraggableHandle';

const ICON_SIZE = 24;
const TITLE_ICON_SIZE = 20;

export interface AdminDrawerProps {
	/** id of the panel, for the handle's aria-controls. */
	id: string;
	/** Translated name: the handle's accessible name and the panel's title. */
	title: string;
	/** localStorage key under which the dragged handle position is kept. */
	handleStorageKey: string;
	handleClassName?: string;
	children: ReactNode;
}

/**
 * A floating edge handle that slides a 320px drawer over the screen behind it.
 * Both drawers that adjust a screen (Answer settings, Map settings) use it, so
 * they open, close, drag and read the same. Styles: the `admin-drawer`
 * molecule. Closes with the close button, the backdrop or Escape. Opening
 * moves focus to the close button; closing returns it to the handle, so a
 * keyboard user never lands on the page body.
 */
const AdminDrawer: FC<AdminDrawerProps> = ({
	id,
	title,
	handleStorageKey,
	handleClassName,
	children,
}) => {
	// The app sets direction through CSS, not a `dir` attribute, so RTL comes
	// in as a modifier class.
	const { t, dir } = useTranslation();
	const [open, setOpen] = useState(false);
	const { handleY, dragging, pointerHandlers, isClickAllowed } =
		useDraggableHandle(handleStorageKey);
	const Icon = CONCEPT_ICONS.adjustScreen;
	const handleRef = useRef<HTMLButtonElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLElement>(null);
	const wasOpen = useRef(false);

	useEffect(() => {
		if (open) {
			closeRef.current?.focus();
		} else if (wasOpen.current) {
			// Only when focus was in the panel (or fell to the body as the panel
			// hid): a click elsewhere on the page keeps its own focus.
			const active = document.activeElement;
			const focusLost = !active || active === document.body || panelRef.current?.contains(active);
			if (focusLost) handleRef.current?.focus();
		}
		wasOpen.current = open;
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') setOpen(false);
		};
		window.addEventListener('keydown', onKey);

		return () => window.removeEventListener('keydown', onKey);
	}, [open]);

	function onHandleClick(): void {
		if (!isClickAllowed()) return;
		setOpen((isOpen) => !isOpen);
	}

	const positioned = handleY !== null;

	return (
		<div className={clsx('admin-drawer', dir === 'rtl' && 'admin-drawer--rtl')}>
			<button
				ref={handleRef}
				type="button"
				className={clsx(
					'admin-drawer__handle',
					handleClassName,
					open && 'admin-drawer__handle--open',
					positioned && 'admin-drawer__handle--positioned',
					dragging && 'admin-drawer__handle--dragging',
				)}
				style={positioned ? { top: `${clampHandleY(handleY)}px` } : undefined}
				aria-expanded={open}
				aria-controls={id}
				aria-label={title}
				title={title}
				{...pointerHandlers}
				onClick={onHandleClick}
			>
				<span className="admin-drawer__handle-icon" aria-hidden>
					<Icon size={ICON_SIZE} />
				</span>
			</button>

			{open && (
				<div
					className="admin-drawer__backdrop"
					onClick={() => setOpen(false)}
					role="presentation"
				/>
			)}

			<aside
				ref={panelRef}
				id={id}
				className={clsx('admin-drawer__panel', open && 'admin-drawer__panel--open')}
				role="dialog"
				aria-modal={open}
				aria-hidden={!open}
				aria-label={title}
			>
				<header className="admin-drawer__header">
					<h2 className="admin-drawer__title">
						<Icon className="admin-drawer__title-icon" size={TITLE_ICON_SIZE} aria-hidden />
						{title}
					</h2>
					<button
						ref={closeRef}
						type="button"
						className="admin-drawer__close"
						onClick={() => setOpen(false)}
						aria-label={t('Close')}
					>
						<X size={20} aria-hidden />
					</button>
				</header>
				{children}
			</aside>
		</div>
	);
};

export default AdminDrawer;
