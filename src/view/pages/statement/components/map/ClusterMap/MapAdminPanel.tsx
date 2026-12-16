import { FC, useCallback } from 'react';
import clsx from 'clsx';
import { setDoc } from 'firebase/firestore';
import {
	Statement,
	StatementSettings,
	MapSettings,
	MapDetailLevel,
	MapFilterMetric,
} from '@freedi/shared-types';
import { createStatementRef } from '@/utils/firebaseUtils';
import { logError } from '@/utils/errorHandling';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { AdminDrawer, ChoiceGroup } from '@/view/components/atomic/molecules/AdminDrawer';
import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';
import type { LocalMapFilter } from './mapLocalFilter';
import { resolveDefaultDetail } from '../mapHelpers/detailLevel';
import MapThemeRebuildSection from './MapThemeRebuildSection';
import { isQuestionResultsOff } from '../../questionScreen/canSeeScore';
import { formatMapThreshold } from './mapThreshold';

interface MapAdminPanelProps {
	statement: Statement;
	settings: StatementSettings;
	/**
	 * True when the viewer is an admin/creator who can change every map setting
	 * AND write the shared filter for everyone. False for a permitted non-admin
	 * viewer, whose filter is always local to their own device.
	 */
	canConfigure: boolean;
	/** This viewer's local filter override (null = following the shared filter). */
	localFilter: LocalMapFilter | null;
	/** Persist/clear this viewer's local filter override. */
	onLocalFilterChange: (filter: LocalMapFilter | null) => void;
	/**
	 * Admin-only scope switch. true (default) → filter edits write the SHARED
	 * setting (everyone sees them); false → edits stay in the admin's local view.
	 */
	applyToEveryone: boolean;
	onApplyToEveryoneChange: (everyone: boolean) => void;
}

const FILTER_ICONS = {
	none: CONCEPT_ICONS.allAnswers,
	consensus: CONCEPT_ICONS.agreement,
	average: CONCEPT_ICONS.averageRating,
} as const satisfies Record<MapFilterMetric, unknown>;

const filterMetricOrder: MapFilterMetric[] = ['none', 'consensus', 'average'];

// The filter threshold spans the full evaluation range; -1 means "show all".
const FILTER_MIN = -1;
const FILTER_MAX = 1;
const FILTER_STEP = 0.05;
const FILTER_DEFAULT = -1;

// Mirror the ClusterBoard defaults so the panel shows what the map renders.
const CARD_FONT_DEFAULT = 0.9;
const CLUSTER_FONT_DEFAULT = 1;
const FONT_MIN = 0.6;
const FONT_MAX = 2.2;
const FONT_STEP = 0.05;

const HANDLE_Y_KEY = 'freedi_map_admin_handle_y';

const detailOrder: MapDetailLevel[] = ['themes', 'ideas', 'everything'];

/**
 * Map settings: the admin's drawer on the topics map. Same shell as Answer
 * settings (`AdminDrawer`); each drawer adjusts the screen behind it.
 */
const MapAdminPanel: FC<MapAdminPanelProps> = ({
	statement,
	settings,
	canConfigure,
	localFilter,
	onLocalFilterChange,
	applyToEveryone,
	onApplyToEveryoneChange,
}) => {
	const { t } = useTranslation();

	const map: MapSettings = settings.map ?? {};
	const cardFont = map.cardFontRem ?? CARD_FONT_DEFAULT;
	const clusterFont = map.clusterFontRem ?? CLUSTER_FONT_DEFAULT;
	const defaultDetail = resolveDefaultDetail(map);
	const allowViewerExpand = map.allowViewerExpand ?? true;
	const showProvenance = map.showProvenance ?? true;
	const allowViewerFilter = map.allowViewerFilter ?? false;

	// The filter that actually drives this viewer's board: their local override
	// when present (viewer, or admin "only me"), otherwise the shared setting.
	// Admin edits write the shared setting only when `writeShared` is true.
	const writeShared = canConfigure && applyToEveryone;
	const filterMetric: MapFilterMetric = localFilter?.filterMetric ?? map.filterMetric ?? 'none';
	const minConsensus = localFilter?.minConsensus ?? map.minConsensus ?? FILTER_DEFAULT;
	const minAverageEvaluation =
		localFilter?.minAverageEvaluation ?? map.minAverageEvaluation ?? FILTER_DEFAULT;

	const update = useCallback(
		(patch: Partial<MapSettings>) => {
			void setDoc(
				createStatementRef(statement.statementId),
				{ statementSettings: { map: patch } },
				{ merge: true },
			).catch((error) => {
				logError(error, {
					operation: 'mapAdminPanel.update',
					statementId: statement.statementId,
				});
			});
		},
		[statement.statementId],
	);

	// Filter writes. When an admin has "apply to everyone" on, edits go to the
	// SHARED statementSettings.map (everyone's view). Otherwise — a non-admin
	// viewer, or an admin filtering "only me" — the edit stays in this device's
	// local override and never touches the shared setting or the DB.
	const updateFilter = useCallback(
		(
			patch: Pick<Partial<MapSettings>, 'filterMetric' | 'minConsensus' | 'minAverageEvaluation'>,
		) => {
			if (writeShared) {
				update(patch);

				return;
			}
			onLocalFilterChange({
				filterMetric: patch.filterMetric ?? filterMetric,
				minConsensus: patch.minConsensus ?? minConsensus,
				minAverageEvaluation: patch.minAverageEvaluation ?? minAverageEvaluation,
			});
		},
		[writeShared, update, onLocalFilterChange, filterMetric, minConsensus, minAverageEvaluation],
	);

	// Admin scope switch. Turning "apply to everyone" ON drops the admin's local
	// override so they see/edit the shared filter; turning it OFF seeds a local
	// override from the current view so they keep filtering just for themselves.
	const handleApplyToEveryone = useCallback(
		(everyone: boolean) => {
			onApplyToEveryoneChange(everyone);
			onLocalFilterChange(everyone ? null : { filterMetric, minConsensus, minAverageEvaluation });
		},
		[
			onApplyToEveryoneChange,
			onLocalFilterChange,
			filterMetric,
			minConsensus,
			minAverageEvaluation,
		],
	);

	const detailLabel = (v: MapDetailLevel): string =>
		v === 'themes' ? t('Themes') : v === 'ideas' ? t('Ideas') : t('Everything');

	const filterMetricLabel = (m: MapFilterMetric): string =>
		m === 'none' ? t('None') : m === 'consensus' ? t('Agreement score') : t('Average rating');

	// The active threshold + which field it writes depend on the chosen metric.
	const activeThreshold = filterMetric === 'average' ? minAverageEvaluation : minConsensus;
	const thresholdLabel = filterMetric === 'consensus' ? t('Minimum score') : t('Minimum rating');

	return (
		<AdminDrawer id="map-admin-drawer" title={t('Map settings')} handleStorageKey={HANDLE_Y_KEY}>
			{/* Filter responses — shown to admins and to permitted viewers */}
			<section className="admin-drawer__section">
				<span className="admin-drawer__section-title">{t('Filter responses')}</span>
				<div className="admin-drawer__row">
					<ChoiceGroup
						ariaLabel={t('Filter by')}
						value={filterMetric}
						onChange={(m) => updateFilter({ filterMetric: m })}
						choices={filterMetricOrder.map((m) => ({
							value: m,
							label: filterMetricLabel(m),
							icon: FILTER_ICONS[m],
						}))}
					/>
					{filterMetric !== 'none' && (
						<div className="admin-drawer__slider-row">
							<span className="admin-drawer__slider-label">{thresholdLabel}</span>
							<input
								type="range"
								className="admin-drawer__slider"
								min={FILTER_MIN}
								max={FILTER_MAX}
								step={FILTER_STEP}
								value={activeThreshold}
								aria-label={thresholdLabel}
								onChange={(e) =>
									updateFilter(
										filterMetric === 'average'
											? { minAverageEvaluation: Number(e.target.value) }
											: { minConsensus: Number(e.target.value) },
									)
								}
							/>
							<span className="admin-drawer__slider-value">
								{formatMapThreshold(filterMetric, activeThreshold)}
							</span>
						</div>
					)}
					<p className="admin-drawer__row-help">
						{t('Only show responses at or above this score')}
					</p>
					{filterMetric !== 'none' && isQuestionResultsOff(statement, Date.now()) && (
						<p className="admin-drawer__row-help" role="note">
							{t('map.filterAppliesWhenResultsOn')}
						</p>
					)}

					{canConfigure ? (
						<>
							<div className="admin-drawer__row-main">
								<span className="admin-drawer__row-label">{t('Apply filter to everyone')}</span>
								<button
									type="button"
									role="switch"
									aria-checked={applyToEveryone}
									aria-label={t('Apply filter to everyone')}
									className={clsx(
										'admin-drawer__toggle',
										applyToEveryone && 'admin-drawer__toggle--on',
									)}
									onClick={() => handleApplyToEveryone(!applyToEveryone)}
								>
									<span className="admin-drawer__toggle-track" />
									<span className="admin-drawer__toggle-knob" />
								</button>
							</div>
							<p className="admin-drawer__row-help">
								{applyToEveryone
									? t('Your filter changes what everyone sees on this map')
									: t('Your filter changes only your own view')}
							</p>
						</>
					) : (
						<>
							<p className="admin-drawer__row-help">
								{t('Your filter changes only your own view')}
							</p>
							{localFilter && (
								<button
									type="button"
									className="admin-drawer__link"
									onClick={() => onLocalFilterChange(null)}
								>
									{t('Reset to shared view')}
								</button>
							)}
						</>
					)}
				</div>
			</section>

			{canConfigure && (
				<>
					{/* Re-theme with AI — admins only; previews before it writes */}
					<MapThemeRebuildSection questionId={statement.statementId} />

					{/* Text size */}
					<section className="admin-drawer__section">
						<span className="admin-drawer__section-title">{t('Map text size')}</span>
						<div className="admin-drawer__slider-row">
							<span className="admin-drawer__slider-label">{t('Cluster title size')}</span>
							<input
								type="range"
								className="admin-drawer__slider"
								min={FONT_MIN}
								max={FONT_MAX}
								step={FONT_STEP}
								value={clusterFont}
								aria-label={t('Cluster title size')}
								onChange={(e) => update({ clusterFontRem: Number(e.target.value) })}
							/>
							<span className="admin-drawer__slider-value">{clusterFont.toFixed(2)}</span>
						</div>
						<div className="admin-drawer__slider-row">
							<span className="admin-drawer__slider-label">{t('Response card size')}</span>
							<input
								type="range"
								className="admin-drawer__slider"
								min={FONT_MIN}
								max={FONT_MAX}
								step={FONT_STEP}
								value={cardFont}
								aria-label={t('Response card size')}
								onChange={(e) => update({ cardFontRem: Number(e.target.value) })}
							/>
							<span className="admin-drawer__slider-value">{cardFont.toFixed(2)}</span>
						</div>
					</section>

					{/* Detail level participants start at */}
					<section className="admin-drawer__section">
						<span className="admin-drawer__section-title">
							{t('Default detail for participants')}
						</span>
						<div className="admin-drawer__row">
							<ChoiceGroup
								layout="segmented"
								ariaLabel={t('Default detail for participants')}
								value={defaultDetail}
								onChange={(v) => update({ defaultDetail: v })}
								choices={detailOrder.map((v) => ({ value: v, label: detailLabel(v) }))}
							/>
							<p className="admin-drawer__row-help">
								{t(
									'How deep the map opens when someone first arrives: themes only, merged ideas, or every original statement.',
								)}
							</p>
						</div>
						<div className="admin-drawer__row">
							<div className="admin-drawer__row-main">
								<span className="admin-drawer__row-label">
									<span className="admin-drawer__row-icon" aria-hidden>
										⧉
									</span>
									{t('Allow participants to expand')}
								</span>
								<button
									type="button"
									role="switch"
									aria-checked={allowViewerExpand}
									aria-label={t('Allow participants to expand')}
									className={clsx(
										'admin-drawer__toggle',
										allowViewerExpand && 'admin-drawer__toggle--on',
									)}
									onClick={() => update({ allowViewerExpand: !allowViewerExpand })}
								>
									<span className="admin-drawer__toggle-track" />
									<span className="admin-drawer__toggle-knob" />
								</button>
							</div>
							<p className="admin-drawer__row-help">
								{t('Let viewers open themes and merged ideas past the default depth.')}
							</p>
						</div>
					</section>

					{/* Provenance */}
					<section className="admin-drawer__section">
						<span className="admin-drawer__section-title">{t('Cluster provenance')}</span>
						<div className="admin-drawer__row">
							<div className="admin-drawer__row-main">
								<span className="admin-drawer__row-label">
									<span className="admin-drawer__row-icon" aria-hidden>
										✨
									</span>
									{t('Show what each cluster was made from')}
								</span>
								<button
									type="button"
									role="switch"
									aria-checked={showProvenance}
									aria-label={t('Show what each cluster was made from')}
									className={clsx(
										'admin-drawer__toggle',
										showProvenance && 'admin-drawer__toggle--on',
									)}
									onClick={() => update({ showProvenance: !showProvenance })}
								>
									<span className="admin-drawer__toggle-track" />
									<span className="admin-drawer__toggle-knob" />
								</button>
							</div>
							<p className="admin-drawer__row-help">
								{t(
									'Display a "made from N responses" line on each cluster so people see how it was formed.',
								)}
							</p>
						</div>
					</section>

					{/* Sharing — let non-admin viewers adjust the filter */}
					<section className="admin-drawer__section">
						<span className="admin-drawer__section-title">{t('Sharing')}</span>
						<div className="admin-drawer__row">
							<div className="admin-drawer__row-main">
								<span className="admin-drawer__row-label">{t('Let viewers filter the map')}</span>
								<button
									type="button"
									role="switch"
									aria-checked={allowViewerFilter}
									aria-label={t('Let viewers filter the map')}
									className={clsx(
										'admin-drawer__toggle',
										allowViewerFilter && 'admin-drawer__toggle--on',
									)}
									onClick={() => update({ allowViewerFilter: !allowViewerFilter })}
								>
									<span className="admin-drawer__toggle-track" />
									<span className="admin-drawer__toggle-knob" />
								</button>
							</div>
							<p className="admin-drawer__row-help">
								{t('When on, anyone who can view the map can adjust the filter')}
							</p>
						</div>
					</section>
				</>
			)}
		</AdminDrawer>
	);
};

export default MapAdminPanel;
