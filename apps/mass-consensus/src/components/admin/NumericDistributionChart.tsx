'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import { formatBinLabel } from '@/lib/utils/numericDistribution';
import type { NumericDistribution } from '@/lib/utils/numericDistribution';
import styles from './NumericDistributionChart.module.scss';

interface NumericDistributionChartProps {
  distribution: NumericDistribution;
}

const PERCENT = 100;

/** Column chart of how many people gave each range of a numeric answer. */
export default function NumericDistributionChart({ distribution }: NumericDistributionChartProps) {
  const { t } = useTranslation();
  const { bins, integer } = distribution;
  const total = bins.reduce((sum, bin) => sum + bin.count, 0);
  const highest = Math.max(...bins.map((bin) => bin.count), 1);

  return (
    <figure className={styles.chart}>
      <figcaption className={styles.chart__caption}>{t('Answer distribution')}</figcaption>
      <ol className={styles.chart__columns}>
        {bins.map((bin) => {
          const label = formatBinLabel(bin, integer);
          const share = total > 0 ? Math.round((bin.count / total) * PERCENT) : 0;

          return (
            <li
              key={bin.from}
              className={styles.chart__column}
              title={`${label}: ${bin.count} (${share}%)`}
            >
              <span className={styles.chart__track}>
                <span className={styles.chart__count}>{bin.count}</span>
                <span
                  className={styles.chart__bar}
                  style={{ height: `${(bin.count / highest) * PERCENT}%` }}
                />
              </span>
              <span className={styles.chart__label}>{label}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
