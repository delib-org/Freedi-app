'use client';

import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { useHeatMapStore, selectHeatMapConfig, selectIsHeatMapLoading } from '@/store/heatMapStore';
import { HeatMapType, HeatLevel, isResearchHeatType } from '@/types/heatMap';
import styles from './HeatMapLegend.module.scss';

interface HeatMapLegendProps {
  className?: string;
}

interface LegendConfig {
  title: string;
  lowLabel: string;
  highLabel: string;
  levels: Array<{
    level: HeatLevel;
    label: string;
  }>;
}

const SIGNED_LEVELS: LegendConfig['levels'] = [
  { level: 1, label: '-1 to -0.5' },
  { level: 2, label: '-0.5 to -0.1' },
  { level: 3, label: '-0.1 to +0.1' },
  { level: 4, label: '+0.1 to +0.5' },
  { level: 5, label: '+0.5 to +1' },
];

const LEGEND_CONFIGS: Record<Exclude<HeatMapType, 'none'>, LegendConfig> = {
  approval: {
    title: 'Approval Score',
    lowLabel: 'Rejected',
    highLabel: 'Approved',
    levels: [
      { level: 1, label: '-1 to -0.5' },
      { level: 2, label: '-0.5 to -0.1' },
      { level: 3, label: '-0.1 to +0.1' },
      { level: 4, label: '+0.1 to +0.5' },
      { level: 5, label: '+0.5 to +1' },
    ],
  },
  comments: {
    title: 'Comments',
    lowLabel: 'Few',
    highLabel: 'Many',
    levels: [
      { level: 1, label: '1' },
      { level: 2, label: '2-4' },
      { level: 3, label: '5-9' },
      { level: 4, label: '10-19' },
      { level: 5, label: '20+' },
    ],
  },
  rating: {
    title: 'Average Rating',
    lowLabel: 'Low',
    highLabel: 'High',
    levels: [
      { level: 1, label: '0-1.4' },
      { level: 2, label: '1.5-2.4' },
      { level: 3, label: '2.5-3.4' },
      { level: 4, label: '3.5-4.4' },
      { level: 5, label: '4.5-5.0' },
    ],
  },
  viewership: {
    title: 'Viewers',
    lowLabel: 'Few',
    highLabel: 'Many',
    levels: [
      { level: 1, label: '<20%' },
      { level: 2, label: '20-39%' },
      { level: 3, label: '40-59%' },
      { level: 4, label: '60-79%' },
      { level: 5, label: '80%+' },
    ],
  },
  suggestions: {
    title: 'Suggestions',
    lowLabel: 'Few',
    highLabel: 'Many',
    levels: [
      { level: 1, label: '1' },
      { level: 2, label: '2-3' },
      { level: 3, label: '4-6' },
      { level: 4, label: '7-10' },
      { level: 5, label: '11+' },
    ],
  },
  // Research Mode: title and ends are translation keys
  corroboration: {
    title: 'researchMode.corroboration',
    lowLabel: 'heatMap.fails',
    highLabel: 'heatMap.holds',
    levels: [
      { level: 1, label: '<30%' },
      { level: 2, label: '30-44%' },
      { level: 3, label: '45-54%' },
      { level: 4, label: '55-69%' },
      { level: 5, label: '70%+' },
    ],
  },
  evaluation: {
    title: 'researchMode.evaluation',
    lowLabel: 'heatMap.against',
    highLabel: 'heatMap.for',
    levels: SIGNED_LEVELS,
  },
  combined: {
    title: 'researchMode.combinedScore',
    lowLabel: 'heatMapLow',
    highLabel: 'heatMapHigh',
    levels: SIGNED_LEVELS,
  },
};

export default function HeatMapLegend({ className }: HeatMapLegendProps) {
  const { t } = useTranslation();
  const config = useHeatMapStore(selectHeatMapConfig);
  const isLoading = useHeatMapStore(selectIsHeatMapLoading);

  // Don't render if heat map is disabled or type is 'none'
  if (!config.isEnabled || config.type === 'none' || !config.showLegend) {
    return null;
  }

  const { type } = config;
  const say = (text: string): string => (isResearchHeatType(type) ? t(text) : text);
  const legend = LEGEND_CONFIGS[type];
  const legendConfig = { ...legend, title: say(legend.title), lowLabel: say(legend.lowLabel), highLabel: say(legend.highLabel) };

  return (
    <div
      className={clsx(styles.legend, styles[config.type], className)}
      role="region"
      aria-label={`${legendConfig.title} heat map legend`}
    >
      <div className={styles.header}>
        <h4 className={styles.title}>{legendConfig.title}</h4>
        {isLoading && (
          <span className={styles.loadingIndicator} aria-label="Loading heat map data">
            Loading...
          </span>
        )}
      </div>

      <div className={styles.scale} role="list" aria-label="Heat intensity levels">
        {legendConfig.levels.map(({ level, label }) => (
          <div
            key={level}
            className={clsx(styles.level, styles[`level-${level}`])}
            role="listitem"
          >
            <div
              className={styles.colorSwatch}
              aria-hidden="true"
            />
            <span className={styles.label}>
              <bdi dir="ltr">{label}</bdi>
            </span>
          </div>
        ))}
      </div>

      <div className={styles.scaleLabels}>
        <span>{legendConfig.lowLabel}</span>
        <span>{legendConfig.highLabel}</span>
      </div>
    </div>
  );
}
