import BurgerIcon from '@/assets/icons/burgerIcon.svg?react';
import EllipsisIcon from '@/assets/icons/ellipsisIcon.svg?react';
import DefaultAvatar from '@/assets/images/avatar.jpg';
import useStatementColor from '@/controllers/hooks/useStatementColor';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { RootState } from '@/redux/store';
import { Statement } from '@freedi/shared-types';
import {
	ComponentProps,
	CSSProperties,
	FC,
	ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import IconButton from '../iconButton/IconButton';
import styles from './Menu.module.scss';
import { Link } from 'react-router';

// Geometry constants mirroring Menu.module.scss `.menuContent.card` sizing —
// keep in sync with the stylesheet.
const CARD_MENU_WIDTH = 260;
const CARD_MENU_MOBILE_MAX_WIDTH = 280;
// Mirrors `.menuContent:not(.card)`: width: min(280px, 100vw - 16px).
const NAV_MENU_MAX_WIDTH = 280;
const MOBILE_BREAKPOINT = 768;
const VIEWPORT_EDGE_MARGIN = 8;
const MENU_BUTTON_GAP = 4;

interface NavMenuStyle extends CSSProperties {
	/** Where the nav menu starts; Menu.module.scss ends it at the screen's bottom edge. */
	'--menu-top'?: string;
}

interface MenuProps extends ComponentProps<'div'> {
	iconColor: string;
	isMenuOpen: boolean;
	setIsOpen: (isOpen: boolean) => void;
	isHamburger?: boolean;
	isCardMenu?: boolean;
	footer?: ReactNode;
	statement?: Statement;
	currentPage?: string;
	children: ReactNode;
	isNavMenu?: boolean;
	isChatMenu?: boolean;
}

const Menu: FC<MenuProps> = ({
	iconColor,
	isMenuOpen,
	setIsOpen,
	children,
	isHamburger = false,
	isCardMenu = false,
	footer,
	statement,
	isNavMenu = true,
	isChatMenu = false,
}) => {
	const { dir } = useTranslation();
	const user = useSelector((state: RootState) => state.creator.creator);
	const avatarSrc = user?.photoURL || DefaultAvatar;
	// color is the luminance-derived contrast ink for the accent background —
	// white text vanishes on light accents (e.g. the option-yellow header).
	const { backgroundColor, color: accentInk } = useStatementColor({ statement });

	const menuRef = useRef<HTMLDivElement>(null);
	const portalRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const [showAbove, setShowAbove] = useState(false);
	const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

	// Simple click outside handler
	useEffect(() => {
		if (!isMenuOpen) return;

		const handleClickOutside = (e: MouseEvent) => {
			const target = e.target as HTMLElement;

			// Check if click is inside the trigger or the (possibly portaled) menu
			if (menuRef.current?.contains(target) || portalRef.current?.contains(target)) {
				return;
			}

			// Close menu if clicked outside
			setIsOpen(false);
		};

		// Add event listener
		document.addEventListener('mousedown', handleClickOutside);

		return () => {
			document.removeEventListener('mousedown', handleClickOutside);
		};
	}, [isMenuOpen, setIsOpen]);

	// Calculate fixed position for card/chat menus to escape overflow containers.
	// useLayoutEffect so the menu never paints in its in-card fallback position
	// (which is clipped/overlapped by sibling cards' stacking contexts).
	useLayoutEffect(() => {
		if (!isMenuOpen || !buttonRef.current) {
			setMenuPosition(null);

			return;
		}

		const buttonRect = buttonRef.current.getBoundingClientRect();
		const windowHeight = window.innerHeight;
		const windowWidth = window.innerWidth;

		// Nav (hamburger) menu: open below the button and grow away from the
		// nearer screen edge. A CSS anchor to one side of the button pushes the
		// menu off-screen whenever the button sits on the other side (RTL puts
		// the header button on the left).
		if (!isChatMenu && !isCardMenu) {
			const menuWidth = Math.min(NAV_MENU_MAX_WIDTH, windowWidth - 2 * VIEWPORT_EDGE_MARGIN);
			const buttonCenterX = buttonRect.left + buttonRect.width / 2;
			let left = buttonCenterX < windowWidth / 2 ? buttonRect.left : buttonRect.right - menuWidth;
			left = Math.max(
				VIEWPORT_EDGE_MARGIN,
				Math.min(left, windowWidth - menuWidth - VIEWPORT_EDGE_MARGIN),
			);

			setShowAbove(false);
			setMenuPosition({ top: buttonRect.bottom + MENU_BUTTON_GAP, left });

			return;
		}
		const buttonCenterY = buttonRect.top + buttonRect.height / 2;

		// If button is in bottom half of screen, show menu above
		const shouldShowAbove = buttonCenterY > windowHeight / 2;
		setShowAbove(shouldShowAbove);

		// Actual rendered menu width (mirrors Menu.module.scss `.card` sizing)
		const menuWidth =
			windowWidth <= MOBILE_BREAKPOINT
				? Math.min(CARD_MENU_MOBILE_MAX_WIDTH, windowWidth - 2 * VIEWPORT_EDGE_MARGIN)
				: CARD_MENU_WIDTH;
		let left = buttonRect.left + buttonRect.width / 2 - menuWidth / 2;

		// Keep menu within viewport horizontally
		if (left < VIEWPORT_EDGE_MARGIN) left = VIEWPORT_EDGE_MARGIN;
		if (left + menuWidth > windowWidth - VIEWPORT_EDGE_MARGIN) {
			left = windowWidth - menuWidth - VIEWPORT_EDGE_MARGIN;
		}

		let top: number;
		if (shouldShowAbove) {
			// Position above button with some gap
			top = buttonRect.top - MENU_BUTTON_GAP; // Will use bottom positioning in CSS
		} else {
			// Position below button
			top = buttonRect.bottom + MENU_BUTTON_GAP;
		}

		setMenuPosition({ top, left });
	}, [isMenuOpen, isChatMenu, isCardMenu]);

	const handleToggle = useCallback(() => {
		setIsOpen(!isMenuOpen);
	}, [isMenuOpen, setIsOpen]);

	// Open menus render in a portal at document.body: position:fixed alone
	// fixes geometry but NOT paint order — the menu stays trapped in the card
	// header's stacking context (position:absolute + z-index), so later sibling
	// cards and their "…" buttons paint over it. Portaling escapes every
	// ancestor stacking/overflow context.
	const usePortal = menuPosition !== null;
	const fitsScreen = usePortal && !isChatMenu && !isCardMenu;
	const fixedStyle: NavMenuStyle | undefined = menuPosition
		? {
				position: 'fixed',
				left: `${menuPosition.left}px`,
				// Under dir="rtl" an over-constrained box drops `left`, so clear the
				// stylesheet's `right` anchor.
				right: 'auto',
				...(showAbove
					? { bottom: `${window.innerHeight - menuPosition.top}px`, top: 'auto' }
					: { top: `${menuPosition.top}px`, bottom: 'auto' }),
				...(fitsScreen ? { '--menu-top': `${menuPosition.top}px` } : {}),
			}
		: undefined;

	const menuContent = isMenuOpen ? (
		<div
			className={[
				styles.menuContent,
				isCardMenu ? styles.card : '',
				isChatMenu ? styles.chatMenu : '',
				(isChatMenu || isCardMenu) && showAbove ? styles.above : '',
				usePortal ? styles.fixed : '',
				fitsScreen ? styles.fitsScreen : '',
			].join(' ')}
			role="menu"
			style={fixedStyle}
		>
			{isNavMenu && !isCardMenu && (
				<div className={styles.menuHeader} style={{ backgroundColor, color: accentInk }}>
					<h2 className={styles.menuTitle}>FreeDi</h2>
					<Link to="/my" className={styles.menuUser}>
						<img className={styles.menuAvatar} src={avatarSrc} alt="User avatar" />
						<span className={styles.menuUsername}>{user?.displayName}</span>
					</Link>
				</div>
			)}

			{children}

			{footer && (
				<div
					className={styles.menuFooter}
					onClick={(e) => e.stopPropagation()}
					style={{ backgroundColor, color: accentInk }}
				>
					{footer}
				</div>
			)}
		</div>
	) : null;

	return (
		<div
			ref={menuRef}
			className={`${styles.menu} ${isMenuOpen ? styles['menu--open'] : ''}`}
			dir={dir}
		>
			<IconButton
				ref={buttonRef}
				onClick={handleToggle}
				aria-haspopup="menu"
				aria-expanded={isMenuOpen}
			>
				{isHamburger ? (
					<BurgerIcon style={{ color: iconColor }} />
				) : (
					<EllipsisIcon style={{ color: iconColor }} />
				)}
			</IconButton>

			{usePortal
				? createPortal(
						<div ref={portalRef} className={`${styles.menu} ${styles['menu--open']}`} dir={dir}>
							{menuContent}
						</div>,
						document.body,
					)
				: menuContent}
		</div>
	);
};

export default Menu;
