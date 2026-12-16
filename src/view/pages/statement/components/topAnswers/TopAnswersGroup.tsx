import { FC, useCallback, useEffect, useId, useRef, useState } from 'react';
import { CutoffBy, ResultsBy, Statement } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { UI } from '@/constants/common';
import {
	requestTopOptionsRecompute,
	setCutoffMethod,
	setCutoffValue,
	setResultsBy,
} from '@/controllers/db/statements/setTopAnswersSettings';
import { getBallotScope, isVotingQuestion } from '@/helpers/ballot';
import {
	ChoiceGroup,
	DrawerGroup,
	DrawerSetting,
} from '@/view/components/atomic/molecules/AdminDrawer';
import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';
import {
	formatRangeValue,
	getRangeConfig,
	toDisplayValue,
} from '../settings/components/choseBy/resultsRangeConfig';
import { CUTOFF_OPTIONS, METRIC_OPTIONS } from './answerSettingsOptions';

const TOP_N_MIN = 1;
const TOP_N_MAX = 20;
const TOP_N_DEFAULT = 5;

interface TopAnswersGroupProps {
	statement: Statement;
}

/**
 * Group 3 of Answer settings: which answers are marked as top. What they are
 * chosen by, then where the line is drawn. Every change asks the server to
 * mark the top answers again, or the marks would wait for the next rating.
 */
const TopAnswersGroup: FC<TopAnswersGroupProps> = ({ statement }) => {
	const { t } = useTranslation();
	const { statementId, resultsSettings } = statement;
	const resultsBy = resultsSettings?.resultsBy ?? ResultsBy.consensus;
	const cutoffBy = resultsSettings?.cutoffBy ?? CutoffBy.topOptions;
	const cutoffChosen = CUTOFF_OPTIONS.some((option) => option.value === cutoffBy);

	const writeAndRecompute = useCallback(
		async (write: () => Promise<void>) => {
			await write();
			await requestTopOptionsRecompute(statementId);
		},
		[statementId],
	);

	const helpKey =
		isVotingQuestion(statement) && getBallotScope(statement) === 'top'
			? 'ballot.topOnlyHint'
			: 'Top answers are highlighted for everyone. Nothing is hidden — every answer stays in the list.';

	return (
		<DrawerGroup title={t('Top answers')} icon={CONCEPT_ICONS.topAnswers}>
			<DrawerSetting label={t('Score answers by')} icon={CONCEPT_ICONS.metric}>
				{(labelId) => (
					<ChoiceGroup
						labelledBy={labelId}
						value={resultsBy}
						onChange={(value) =>
							void writeAndRecompute(() => setResultsBy(statementId, resultsSettings, value))
						}
						choices={METRIC_OPTIONS.map((option) => ({
							value: option.value,
							label: t(option.labelKey),
							icon: option.icon,
						}))}
					/>
				)}
			</DrawerSetting>
			<DrawerSetting label={t('Which answers count as top')} icon={CONCEPT_ICONS.cutoff}>
				{(labelId) => (
					<>
						<ChoiceGroup
							labelledBy={labelId}
							value={cutoffChosen ? cutoffBy : null}
							onChange={(value) =>
								void writeAndRecompute(() => setCutoffMethod(statementId, resultsSettings, value))
							}
							choices={CUTOFF_OPTIONS.map((option) => ({
								value: option.value,
								label: t(option.labelKey),
								icon: option.icon,
							}))}
						/>
						{cutoffChosen && <CutoffSlider statement={statement} onWrite={writeAndRecompute} />}
						<p className="admin-drawer__row-help">{t(helpKey)}</p>
					</>
				)}
			</DrawerSetting>
		</DrawerGroup>
	);
};

export default TopAnswersGroup;

interface CutoffSliderProps {
	statement: Statement;
	onWrite: (write: () => Promise<void>) => Promise<void>;
}

/**
 * The number of answers, or the minimum score. A drag fires many changes, so
 * the slider keeps its own value and writes once, after the drag settles.
 */
function CutoffSlider({ statement, onWrite }: CutoffSliderProps) {
	const { t } = useTranslation();
	const sliderId = useId();
	const { statementId, resultsSettings } = statement;
	const resultsBy = resultsSettings?.resultsBy ?? ResultsBy.consensus;
	const isTopN = (resultsSettings?.cutoffBy ?? CutoffBy.topOptions) === CutoffBy.topOptions;
	const rangeConfig = getRangeConfig(resultsBy);
	const writeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const storedValue = isTopN
		? (resultsSettings?.numberOfResults ?? TOP_N_DEFAULT)
		: toDisplayValue(rangeConfig, resultsBy, resultsSettings?.cutoffNumber ?? 0);
	const [sliderValue, setSliderValue] = useState<number>(storedValue);

	useEffect(() => {
		setSliderValue(storedValue);
	}, [storedValue]);

	useEffect(
		() => () => {
			if (writeTimerRef.current) clearTimeout(writeTimerRef.current);
		},
		[],
	);

	function handleChange(displayValue: number): void {
		setSliderValue(displayValue);
		if (writeTimerRef.current) clearTimeout(writeTimerRef.current);
		writeTimerRef.current = setTimeout(() => {
			writeTimerRef.current = null;
			const stored = isTopN ? displayValue : rangeConfig.convert(displayValue);
			void onWrite(() => setCutoffValue(statementId, resultsSettings, stored));
		}, UI.DEBOUNCE_DELAY);
	}

	const label = isTopN ? t('Number of answers') : t('Minimum score');

	return (
		<div className="admin-drawer__slider-row">
			<label className="admin-drawer__slider-label" htmlFor={sliderId}>
				{label}
			</label>
			<input
				id={sliderId}
				type="range"
				className="admin-drawer__slider"
				min={isTopN ? TOP_N_MIN : rangeConfig.min}
				max={isTopN ? TOP_N_MAX : rangeConfig.max}
				step={isTopN ? 1 : rangeConfig.step}
				value={sliderValue}
				onChange={(e) => handleChange(e.target.valueAsNumber)}
			/>
			<output className="admin-drawer__slider-value" htmlFor={sliderId}>
				{isTopN ? sliderValue : formatRangeValue(rangeConfig, Math.round(sliderValue))}
			</output>
		</div>
	);
}
