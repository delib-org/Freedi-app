import { FC, useEffect, useState } from 'react';
import { ArrowUpRight, FileSignature, ImagePlus, RefreshCw, Undo2 } from 'lucide-react';
import DeleteIcon from '@/assets/icons/delete.svg?react';
import DocumentIcon from '@/assets/icons/document.svg?react';
import EditIcon from '@/assets/icons/editIcon.svg?react';
import EyeIcon from '@/assets/icons/eye.svg?react';
import EyeCrossIcon from '@/assets/icons/eyeCross.svg?react';
import LightBulbIcon from '@/assets/icons/lightBulbIcon.svg?react';
import QuestionMarkIcon from '@/assets/icons/questionIcon.svg?react';
import NetworkIcon from '@/assets/icons/networkIcon.svg?react';
import { deleteStatementFromDB } from '@/controllers/db/statements/deleteStatements';
import { toggleIsDocument } from '@/controllers/db/statements/setIsDocument';
import { toggleStatementHide } from '@/controllers/db/statements/setStatements';
import { changeStatementType } from '@/controllers/db/statements/changeStatementType';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { useRouteTargets } from '@/controllers/statementRouter/useRouteTargets';
import Menu from '@/view/components/menu/Menu';
import MenuOption from '@/view/components/menu/MenuOption';
import AnswerFollowRow from '@/view/components/notifications/AnswerFollowRow';
import RoutePicker from '@/view/components/statementRouter/RoutePicker/RoutePicker';
import { Statement, StatementType } from '@freedi/shared-types';
import { useSelector } from 'react-redux';
import { creatorSelector } from '@/redux/creator/creatorSlice';
import { signLinkFor } from '@/utils/signLink';

interface Props {
	statement: Statement;
	isAuthorized: boolean;
	isAdmin: boolean;
	canToggleHide: boolean;
	isCardMenuOpen: boolean;
	setIsCardMenuOpen: (isOpen: boolean) => void;
	isEdit: boolean;
	setIsEdit: (isEdit: boolean) => void;
	handleSetOption: () => void;
	onIntegrate?: () => void;
	/** Admin-only: opens the image upload. Leave out when the answer has an image. */
	onAddImage?: () => void;
	/** Admin-only, AI proposals: redraft the proposal from its source answers. */
	onRegenerateProposal?: () => void;
	/** Admin-only, AI proposals: restore the source answers and hide the proposal. */
	onReverseSynthesis?: () => void;
}

const SolutionMenu: FC<Props> = ({
	statement,
	isAdmin,
	isAuthorized,
	canToggleHide,
	isCardMenuOpen,
	setIsCardMenuOpen,
	isEdit,
	setIsEdit,
	handleSetOption,
	onIntegrate,
	onAddImage,
	onRegenerateProposal,
	onReverseSynthesis,
}) => {
	const { t } = useTranslation();
	const user = useSelector(creatorSelector);
	const routeTargets = useRouteTargets(statement);
	const [showRoutePicker, setShowRoutePicker] = useState(false);
	const isCreator = statement.creatorId === user?.uid;
	const isCreatorOrAdmin = isCreator || isAdmin;
	const canManage = isCreatorOrAdmin || statement.statementType === StatementType.statement;
	const signLink = signLinkFor(statement, [], user?.uid);
	const isOption = statement.statementType === StatementType.option;
	const isDocumentMarked = statement.isDocument === true;
	const isHide = statement.hide ? true : false;
	const isResearch = statement.statementType === StatementType.question;

	useEffect(() => {
		if (isCardMenuOpen) {
			const timer = setTimeout(() => {
				setIsCardMenuOpen(false);
			}, 35000);

			return () => clearTimeout(timer);
		}
	}, [isCardMenuOpen]);

	function handleToggleHideStatement() {
		toggleStatementHide(statement.statementId);
	}

	if (!isAuthorized) return null;
	if (!canManage && !signLink) return null;

	return (
		<>
			<Menu
				setIsOpen={setIsCardMenuOpen}
				isMenuOpen={isCardMenuOpen}
				iconColor="#5899E0"
				isCardMenu={true}
				isNavMenu={false}
			>
				{isOption && (
					<AnswerFollowRow answer={statement} onLeave={() => setIsCardMenuOpen(false)} />
				)}
				{signLink && (
					<MenuOption
						label={t('Open in Sign')}
						icon={<FileSignature size={20} />}
						onOptionClick={() => window.location.assign(signLink.url)}
					/>
				)}
				{isAuthorized && isCreatorOrAdmin && (
					<MenuOption
						label={t('Edit Text')}
						icon={<EditIcon />}
						onOptionClick={() => {
							setIsEdit(!isEdit);
							setIsCardMenuOpen(false);
						}}
					/>
				)}
				{canManage && (
					<MenuOption
						isOptionSelected={isOption}
						icon={<LightBulbIcon />}
						label={isOption ? t('Unmark as a Solution') : t('Mark as a Solution')}
						onOptionClick={() => {
							handleSetOption();
							setIsCardMenuOpen(false);
						}}
					/>
				)}
				{canManage && (
					<MenuOption
						isOptionSelected={isResearch}
						icon={<QuestionMarkIcon />}
						label={isResearch ? t('Unmark as a Question') : t('Mark as a Question')}
						onOptionClick={async () => {
							const newType =
								statement.statementType === StatementType.question
									? StatementType.statement
									: StatementType.question;
							const result = await changeStatementType(statement, newType, isAuthorized);
							if (!result.success && result.error) {
								alert(result.error);
							}
							setIsCardMenuOpen(false);
						}}
					/>
				)}
				{canManage && canToggleHide && (
					<MenuOption
						isOptionSelected={isHide}
						icon={isHide ? <EyeIcon /> : <EyeCrossIcon />}
						label={isHide ? t('Unhide') : t('Hide')}
						onOptionClick={() => {
							handleToggleHideStatement();
							setIsCardMenuOpen(false);
						}}
					/>
				)}
				{isAdmin && isOption && (
					<MenuOption
						isOptionSelected={isDocumentMarked}
						icon={<DocumentIcon />}
						label={isDocumentMarked ? t('Unmark as a Document') : t('Mark as a Document')}
						onOptionClick={() => {
							toggleIsDocument(statement.statementId);
							setIsCardMenuOpen(false);
						}}
					/>
				)}
				{isAdmin && onAddImage && (
					<MenuOption
						label={t('Add Image')}
						icon={<ImagePlus size={20} />}
						onOptionClick={() => {
							onAddImage();
							setIsCardMenuOpen(false);
						}}
					/>
				)}
				{isAdmin && onIntegrate && (
					<MenuOption
						label={t('Integrate Similar')}
						icon={<NetworkIcon />}
						onOptionClick={() => {
							onIntegrate();
							setIsCardMenuOpen(false);
						}}
					/>
				)}
				{isAdmin && onRegenerateProposal && (
					<MenuOption
						label={t('Regenerate proposal (admin)')}
						icon={<RefreshCw size={20} />}
						onOptionClick={() => {
							setIsCardMenuOpen(false);
							onRegenerateProposal();
						}}
					/>
				)}
				{isAdmin && onReverseSynthesis && (
					<MenuOption
						label={t('Reverse synthesis (admin)')}
						icon={<Undo2 size={20} />}
						onOptionClick={() => {
							setIsCardMenuOpen(false);
							onReverseSynthesis();
						}}
					/>
				)}
				{canManage && routeTargets.length > 0 && (
					<MenuOption
						label={t('Continue in…')}
						icon={<ArrowUpRight size={20} />}
						onOptionClick={() => {
							setShowRoutePicker(true);
							setIsCardMenuOpen(false);
						}}
					/>
				)}
				{isAuthorized && isCreatorOrAdmin && (
					<MenuOption
						label={t('Delete')}
						icon={<DeleteIcon />}
						onOptionClick={() => {
							deleteStatementFromDB(statement, isAuthorized, t);
							setIsCardMenuOpen(false);
						}}
					/>
				)}
			</Menu>
			<RoutePicker
				statement={statement}
				isOpen={showRoutePicker}
				onClose={() => setShowRoutePicker(false)}
			/>
		</>
	);
};

export default SolutionMenu;
