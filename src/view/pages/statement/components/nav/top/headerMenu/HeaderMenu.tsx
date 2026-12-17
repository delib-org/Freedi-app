import { FC, ReactNode, useRef, useState } from 'react';
import { Statement, Screen } from '@freedi/shared-types';

// Icons
import DisconnectIcon from '@/assets/icons/disconnectIcon.svg?react';
import FollowMe from '@/assets/icons/follow.svg?react';
import InvitationIcon from '@/assets/icons/invitation.svg?react';
import ShareIcon from '@/assets/icons/shareIcon.svg?react';
import SettingsIcon from '@/assets/icons/settings.svg?react';
import TriangleIcon from '@/assets/icons/triangle.svg?react';
import HomeIcon from '@/assets/icons/homeIcon.svg?react';
import MapIcon from '@/assets/icons/navMainPageIcon.svg?react';
import AskIcon from '@/assets/icons/addQuestion.svg?react';
import GlobeIcon from '@/assets/icons/globe.svg?react';
import { ChevronDown, FileSignature } from 'lucide-react';

// Components
import Menu from '@/view/components/menu/Menu';
import MenuOption from '@/view/components/menu/MenuOption';
import ChangeLanguage from '@/view/components/changeLanguage/ChangeLanguage';
import LanguagePill from '@/view/components/atomic/atoms/LanguagePill/LanguagePill';
import { LANGUAGES } from '@/constants/Languages';

// Styles
import styles from './HeaderMenu.module.scss';

interface HeaderMenuProps {
	statement: Statement;
	isMenuOpen: boolean;
	setIsMenuOpen: (value: boolean) => void;
	headerStyle: { color: string; backgroundColor: string };
	isAdmin: boolean;
	currentLanguage: string;
	t: (key: string) => string;
	onShare: () => void;
	onLogout: () => void;
	onFollowMe: () => void;
	onInvitePanel: () => void;
	onNavigateToSettings: () => void;
	onNavigateToScreen: (screen: Screen) => void;
	onNavigateToClusterMap: () => void;
	/** When set, the menu opens with a Home row that calls it. */
	onNavigateHome?: () => void;
	/** When set, the menu has an "Ask a question" row right after Home that calls it. */
	onAskQuestion?: () => void;
	isFollowMeActive?: boolean;
	/** 'tint' sits on a tinted header: no painted wrapper, language moves into the menu. */
	variant?: 'default' | 'tint';
	/** When set, the menu has an "Open in Sign" row right after Share. */
	signUrl?: string;
	/** The notification choice for this screen, right after Share. */
	notificationItem?: ReactNode;
}

const HeaderMenu: FC<HeaderMenuProps> = ({
	statement,
	isMenuOpen,
	setIsMenuOpen,
	headerStyle,
	isAdmin,
	currentLanguage,
	t,
	onShare,
	onLogout,
	onFollowMe,
	onInvitePanel,
	onNavigateToSettings,
	onNavigateToScreen,
	onNavigateToClusterMap,
	onNavigateHome,
	onAskQuestion,
	isFollowMeActive,
	variant = 'default',
	signUrl,
	notificationItem,
}) => {
	const [showLanguagePopover, setShowLanguagePopover] = useState(false);
	const [showMaps, setShowMaps] = useState(false);
	const languagePillRef = useRef<HTMLButtonElement>(null);
	const languageRowRef = useRef<HTMLButtonElement>(null);

	const menuIconStyle = {
		color: headerStyle.backgroundColor,
		width: '24px',
	};

	const menuHeaderStyle = {
		backgroundColor: headerStyle.backgroundColor,
		color: headerStyle.color,
	};

	const isTint = variant === 'tint';
	const languagePill = (
		<span className="language-pill-anchor">
			<LanguagePill
				ref={languagePillRef}
				currentLanguage={currentLanguage}
				isOpen={showLanguagePopover}
				onClick={() => setShowLanguagePopover((prev) => !prev)}
			/>
			{showLanguagePopover && (
				<ChangeLanguage
					onClose={() => setShowLanguagePopover(false)}
					returnFocusRef={languagePillRef}
					align="end"
				/>
			)}
		</span>
	);

	const currentLanguageName = LANGUAGES.find((lang) => lang.code === currentLanguage)?.label ?? '';

	// In the tint menu the language is an ordinary row; its list opens in place under it.
	const languageRow = (
		<>
			<MenuOption
				label={t('Language')}
				icon={<GlobeIcon style={{ width: '24px' }} />}
				onOptionClick={() => setShowLanguagePopover((prev) => !prev)}
				buttonRef={languageRowRef}
				aria-expanded={showLanguagePopover}
			>
				<span className={styles.languageCurrent}>{currentLanguageName}</span>
				<span className={`${styles.chevron} ${showLanguagePopover ? styles['chevron--open'] : ''}`}>
					<ChevronDown size={16} aria-hidden="true" />
				</span>
			</MenuOption>
			{showLanguagePopover && (
				<div className={styles.menuLanguage}>
					<ChangeLanguage
						onClose={() => setShowLanguagePopover(false)}
						returnFocusRef={languageRowRef}
						isInline
						align="end"
					/>
				</div>
			)}
		</>
	);

	const handleNavigateToMap = (screen: Screen) => {
		onNavigateToScreen(screen);
		setIsMenuOpen(false);
	};

	// The maps are one row; their list opens in place under it, like the language list.
	const mapRows = (
		<>
			<MenuOption
				label={t('Maps')}
				icon={<MapIcon style={menuIconStyle} />}
				onOptionClick={() => setShowMaps((prev) => !prev)}
				aria-expanded={showMaps}
			>
				<span className={`${styles.chevron} ${showMaps ? styles['chevron--open'] : ''}`}>
					<ChevronDown size={16} aria-hidden="true" />
				</span>
			</MenuOption>
			{showMaps && (
				<div className={styles.menuMaps} role="group" aria-label={t('Maps')}>
					<MenuOption
						label={t('Agreement Map')}
						icon={<TriangleIcon style={menuIconStyle} />}
						onOptionClick={() => handleNavigateToMap(Screen.agreementMap)}
					/>
					<MenuOption
						label={t('Disagreement map')}
						icon={<TriangleIcon style={menuIconStyle} />}
						onOptionClick={() => handleNavigateToMap(Screen.polarizationIndex)}
					/>
					<MenuOption
						label={t('Mind map')}
						icon={<MapIcon style={menuIconStyle} />}
						onOptionClick={() => handleNavigateToMap(Screen.mindMap)}
					/>
					<MenuOption
						label={t('Topics map')}
						icon={<MapIcon style={menuIconStyle} />}
						onOptionClick={() => {
							onNavigateToClusterMap();
							setIsMenuOpen(false);
						}}
					/>
					{statement.statementSettings?.enableSubQuestionsMap !== false && (
						<MenuOption
							label={t('Questions map')}
							icon={<MapIcon style={menuIconStyle} />}
							onOptionClick={() => handleNavigateToMap(Screen.subQuestionsMap)}
						/>
					)}
				</div>
			)}
		</>
	);

	return (
		<div
			className={isTint ? `${styles.headerMenu} ${styles['headerMenu--tint']}` : styles.headerMenu}
			style={isTint ? undefined : menuHeaderStyle}
		>
			<Menu
				statement={statement}
				setIsOpen={setIsMenuOpen}
				isMenuOpen={isMenuOpen}
				iconColor={headerStyle.color}
				isHamburger={true}
				footer={
					<div className={styles.menuFooter}>
						<MenuOption
							label={t('Disconnect')}
							icon={<DisconnectIcon />}
							onOptionClick={onLogout}
							// inherits the accent's contrast ink from the menu footer
						/>
					</div>
				}
			>
				{onNavigateHome && (
					<MenuOption
						label={t('Home')}
						icon={<HomeIcon style={menuIconStyle} />}
						onOptionClick={onNavigateHome}
					/>
				)}
				{onAskQuestion && (
					<MenuOption
						label={t('Ask a question')}
						icon={<AskIcon style={menuIconStyle} />}
						onOptionClick={onAskQuestion}
					/>
				)}
				<MenuOption
					label={t('Share')}
					icon={<ShareIcon style={menuIconStyle} />}
					onOptionClick={onShare}
				/>
				{notificationItem}
				{signUrl && (
					<MenuOption
						label={t('Open in Sign')}
						icon={<FileSignature size={20} style={{ width: '24px' }} />}
						onOptionClick={() => window.location.assign(signUrl)}
					/>
				)}

				{mapRows}

				{isAdmin && (
					<>
						<MenuOption
							label={
								isFollowMeActive ? t('Stop bringing everyone') : t('Bring everyone to my screen')
							}
							icon={<FollowMe style={menuIconStyle} />}
							onOptionClick={onFollowMe}
						/>
						<MenuOption
							label={t('Invite with PIN number')}
							icon={<InvitationIcon style={menuIconStyle} />}
							onOptionClick={onInvitePanel}
						/>
						<MenuOption
							label={t('Research Dashboard')}
							icon={<MapIcon style={menuIconStyle} />}
							onOptionClick={() => handleNavigateToMap(Screen.research)}
						/>
						<MenuOption
							label={t('Settings')}
							icon={<SettingsIcon style={menuIconStyle} />}
							onOptionClick={onNavigateToSettings}
						/>
					</>
				)}
				{isTint && languageRow}
			</Menu>

			{variant === 'default' && languagePill}
		</div>
	);
};

export default HeaderMenu;
