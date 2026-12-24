import { FC, useState } from 'react';
import { Statement, StatementType } from '@freedi/shared-types';
import { Download, Users, FlaskConical, Sparkles } from 'lucide-react';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { creatorSelector } from '@/redux/creator/creatorSlice';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { buildExportFile } from '@freedi/shared-utils';
import { fetchFullExport } from '@/controllers/db/fullExport/fullExportController';
import { exportPrivacyPreservingData } from '@/utils/privacyExportUtils';
import { logError } from '@/utils/errorHandling';
import { TIME } from '@/constants/common';
import {
	downloadResearchLogsAsJSON,
	downloadResearchLogsByQuestionAsJSON,
} from '@/controllers/db/researchLogs/researchLogger';
import {
	downloadStrategicExport,
	fetchStrategicExport,
} from '@/controllers/db/strategicExport/strategicExportController';
import {
	fetchPrivacyExport,
	downloadPrivacyExport,
} from '@/controllers/db/privacyExport/privacyExportController';
import type { ExportFormat } from '@/types/export';
import styles from './EnhancedAdvancedSettings.module.scss';

interface ExportSettingsProps {
	statement: Statement;
	subStatements: Statement[];
}

const HALF_HOUR_MS = 30 * TIME.MINUTE;
const HALF_HOUR_SECONDS = HALF_HOUR_MS / TIME.SECOND;

/** A `datetime-local` value (the admin's own time zone) as epoch ms, on the half hour the server takes. */
function toHalfHour(localDateTime: string): number {
	return Math.round(new Date(localDateTime).getTime() / HALF_HOUR_MS) * HALF_HOUR_MS;
}

const ExportSettings: FC<ExportSettingsProps> = ({ statement, subStatements }) => {
	const { t } = useTranslation();
	const creator = useAppSelector(creatorSelector);
	const isSysAdmin = creator?.systemAdmin === true;

	const [isExporting, setIsExporting] = useState<{ json: boolean; csv: boolean }>({
		json: false,
		csv: false,
	});

	const [isUserDataExporting, setIsUserDataExporting] = useState<{ json: boolean; csv: boolean }>({
		json: false,
		csv: false,
	});

	const [isResearchExporting, setIsResearchExporting] = useState(false);
	const [isQuestionResearchExporting, setIsQuestionResearchExporting] = useState(false);

	const [userDataExportError, setUserDataExportError] = useState<string | null>(null);
	const [splitTime, setSplitTime] = useState('');

	const [fullExportError, setFullExportError] = useState<string | null>(null);
	const [exportedCount, setExportedCount] = useState<number | null>(null);

	const [isStrategicExporting, setIsStrategicExporting] = useState(false);
	const [strategicExportError, setStrategicExportError] = useState<string | null>(null);

	const isQuestion = statement.statementType === StatementType.question;

	async function handleExport(format: ExportFormat) {
		setIsExporting((prev) => ({ ...prev, [format]: true }));
		setFullExportError(null);
		setExportedCount(null);
		try {
			// The server reads every child (hidden included); never the Redux list,
			// which only holds what the admin's screens happened to load.
			const {
				mainStatement,
				subStatements: rows,
				meta,
			} = await fetchFullExport({
				statementId: statement.statementId,
			});

			buildExportFile({ mainStatement, subStatements: rows }, format, meta);
			setExportedCount(meta.total);
		} catch (error) {
			setFullExportError(error instanceof Error ? error.message : t('Export failed'));
			logError(error, {
				operation: 'ExportSettings.handleExport',
				statementId: statement.statementId,
				metadata: { format },
			});
		} finally {
			setIsExporting((prev) => ({ ...prev, [format]: false }));
		}
	}

	async function handleResearchExport() {
		setIsResearchExporting(true);
		try {
			await downloadResearchLogsAsJSON(statement.topParentId || statement.statementId);
		} catch (error) {
			logError(error, {
				operation: 'ExportSettings.handleResearchExport',
				statementId: statement.statementId,
			});
		} finally {
			setIsResearchExporting(false);
		}
	}

	async function handleQuestionResearchExport() {
		setIsQuestionResearchExporting(true);
		try {
			await downloadResearchLogsByQuestionAsJSON(statement.statementId);
		} catch (error) {
			logError(error, {
				operation: 'ExportSettings.handleQuestionResearchExport',
				statementId: statement.statementId,
			});
		} finally {
			setIsQuestionResearchExporting(false);
		}
	}

	async function handleUserDataExport(format: ExportFormat) {
		setIsUserDataExporting((prev) => ({ ...prev, [format]: true }));
		setUserDataExportError(null);
		try {
			// Prefer the server-side export: it reads every option and all raw
			// per-user data with the Admin SDK, aggregates + k-anonymizes there, and
			// returns only the anonymized result — so the option list is always
			// complete and raw data never reaches the browser.
			try {
				const data = await fetchPrivacyExport({
					statementId: statement.statementId,
					...(splitTime ? { splitAt: toHalfHour(splitTime) } : {}),
				});
				downloadPrivacyExport(data, statement.statement, format);
			} catch (serverError) {
				// Fall back to the client-side path (e.g. if the function is
				// unavailable). This may under-count options when the listener is
				// only partially hydrated, so it is a fallback, not the default.
				logError(serverError, {
					operation: 'ExportSettings.handleUserDataExport.serverFallback',
					statementId: statement.statementId,
					metadata: { format },
				});
				await exportPrivacyPreservingData(statement, subStatements, format);
			}
		} catch (error) {
			setUserDataExportError(t('Export failed'));
			logError(error, {
				operation: 'ExportSettings.handleUserDataExport',
				statementId: statement.statementId,
				metadata: { format },
			});
		} finally {
			setIsUserDataExporting((prev) => ({ ...prev, [format]: false }));
		}
	}

	async function handleStrategicExport() {
		setIsStrategicExporting(true);
		setStrategicExportError(null);
		try {
			const exportData = await fetchStrategicExport({
				questionStatementId: statement.statementId,
			});
			downloadStrategicExport(exportData, statement.statementId);
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Strategic export failed';
			setStrategicExportError(message);
			logError(error, {
				operation: 'ExportSettings.handleStrategicExport',
				statementId: statement.statementId,
			});
		} finally {
			setIsStrategicExporting(false);
		}
	}

	return (
		<div className={styles.dataExportSection}>
			<h4 className={styles.sectionTitle}>
				<Download size={18} />
				{t('Export Statement Data')}
			</h4>
			<p className={styles.sectionDescription}>
				{t(
					'Download this statement and everything under it, sub-questions and their answers included',
				)}
			</p>
			<div className={styles.exportButtons}>
				<button
					type="button"
					className={styles.exportButton}
					onClick={() => handleExport('json')}
					disabled={isExporting.json}
				>
					<Download size={18} />
					{isExporting.json ? t('Exporting...') : t('Export JSON')}
				</button>
				<button
					type="button"
					className={styles.exportButton}
					onClick={() => handleExport('csv')}
					disabled={isExporting.csv}
				>
					<Download size={18} />
					{isExporting.csv ? t('Exporting...') : t('Export CSV')}
				</button>
			</div>
			{fullExportError && (
				<p className={styles.exportInfo} role="alert">
					{fullExportError}
				</p>
			)}
			<p className={styles.exportInfo}>
				{exportedCount === null
					? t('Exports every sub-statement, hidden ones included')
					: t('Exported {{count}} sub-statements').replace('{{count}}', String(exportedCount))}
			</p>

			{/* Divider */}
			<div className={styles.exportDivider} />

			{/* User Data Export */}
			<h4 className={styles.sectionTitle}>
				<Users size={18} />
				{t('Export User Evaluation Data')}
			</h4>
			<p className={styles.sectionDescription}>
				{t(
					'Export evaluation data with demographic breakdowns. Privacy is protected using k-anonymity - demographic details are only shown when 3+ users share the same characteristic.',
				)}
			</p>
			<label className={styles.exportField}>
				<span>{t('Count activity before and after this time (optional)')}</span>
				<input
					type="datetime-local"
					step={HALF_HOUR_SECONDS}
					value={splitTime}
					onChange={(event) => setSplitTime(event.target.value)}
				/>
			</label>
			<div className={styles.exportButtons}>
				<button
					type="button"
					className={styles.exportButton}
					onClick={() => handleUserDataExport('json')}
					disabled={isUserDataExporting.json}
				>
					<Download size={18} />
					{isUserDataExporting.json ? t('Exporting...') : t('Export JSON')}
				</button>
				<button
					type="button"
					className={styles.exportButton}
					onClick={() => handleUserDataExport('csv')}
					disabled={isUserDataExporting.csv}
				>
					<Download size={18} />
					{isUserDataExporting.csv ? t('Exporting...') : t('Export CSV')}
				</button>
			</div>
			{userDataExportError && (
				<p className={styles.exportInfo} role="alert">
					{userDataExportError}
				</p>
			)}
			<p className={styles.exportInfo}>
				{t('Includes evaluation counts, demographic breakdowns, and anonymized data')}
			</p>

			{/* Strategic Report (AI-Ready JSON) — only for questions */}
			{isQuestion && (
				<>
					<div className={styles.exportDivider} />
					<h4 className={styles.sectionTitle}>
						<Sparkles size={18} />
						{t('Strategic Report (AI-Ready JSON)')}
					</h4>
					<p className={styles.sectionDescription}>
						{t(
							'Generates an aggregated, topic-grouped report ready for AI analysis. Combines similar suggestions, recomputes consensus, and adds demographic breakdowns under k-anonymity.',
						)}
					</p>
					<div className={styles.exportButtons}>
						<button
							type="button"
							className={styles.exportButton}
							onClick={handleStrategicExport}
							disabled={isStrategicExporting}
						>
							<Sparkles size={18} />
							{isStrategicExporting ? t('Generating report…') : t('Generate Report')}
						</button>
					</div>
					{strategicExportError && (
						<p className={styles.exportInfo} role="alert">
							{strategicExportError}
						</p>
					)}
					<p className={styles.exportInfo}>
						{t(
							'Clustering will be triggered automatically if it has not run yet. This may take up to a minute.',
						)}
					</p>
				</>
			)}

			{/* Research Logs Export — system admins only */}
			{isSysAdmin && (
				<>
					<div className={styles.exportDivider} />
					<h4 className={styles.sectionTitle}>
						<FlaskConical size={18} />
						{t('Export Research Logs')}
					</h4>
					<p className={styles.sectionDescription}>
						{t('Download pseudonymized action logs for offline research analysis')}
					</p>
					<div className={styles.exportButtons}>
						<button
							type="button"
							className={styles.exportButton}
							onClick={handleQuestionResearchExport}
							disabled={isQuestionResearchExporting}
						>
							<Download size={18} />
							{isQuestionResearchExporting ? t('Exporting...') : t('Export This Question')}
						</button>
						<button
							type="button"
							className={styles.exportButton}
							onClick={handleResearchExport}
							disabled={isResearchExporting}
						>
							<Download size={18} />
							{isResearchExporting ? t('Exporting...') : t('Export All Research')}
						</button>
					</div>
				</>
			)}
		</div>
	);
};

export default ExportSettings;
