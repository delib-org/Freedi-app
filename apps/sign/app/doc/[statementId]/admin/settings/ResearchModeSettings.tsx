'use client';

import { useId, useRef } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import {
  DEFAULT_RESEARCH_MODE_ADVANCED,
  RESEARCH_MODE_LIMITS,
  ResearchModeAdvanced,
  resolveResearchModeAdvanced,
  ResearchModeSettings as ResearchModeFields,
} from '@freedi/shared-types';
import { IdentityDisplayMode } from '@/types/demographics';
import styles from '../admin.module.scss';

interface EditableSettings extends ResearchModeFields {
  enableSuggestions: boolean;
  requireGoogleLogin: boolean;
  hideUserIdentity: boolean;
  identityDisplayMode: IdentityDisplayMode;
}

interface ResearchModeSettingsProps {
  settings: EditableSettings;
  onChange: (change: Partial<EditableSettings>) => void;
}

const PERCENT = 100;
/** Stored as a fraction, shown as a percentage. */
const DISPLAY_SCALE: Record<keyof ResearchModeAdvanced, number> = {
  refutationWeight: 1,
  waitingPeriodDays: 1,
  closureThreshold: PERCENT,
};
const ADVANCED_KEYS = Object.keys(DISPLAY_SCALE) as (keyof ResearchModeAdvanced)[];

function toDisplay(key: keyof ResearchModeAdvanced, value: number): number {
  // Two decimals: 0.9 * 100 must not print as 90.00000000000001.
  return Math.round(value * DISPLAY_SCALE[key] * PERCENT) / PERCENT;
}

interface ToggleRowProps {
  label: string;
  descriptions?: string[];
  pressed: boolean;
  onToggle: () => void;
}

function ToggleRow({ label, descriptions = [], pressed, onToggle }: ToggleRowProps) {
  const id = useId();

  return (
    <div className={styles.settingRow}>
      <div className={styles.settingInfo}>
        <p id={id} className={styles.settingLabel}>{label}</p>
        {descriptions.map((text) => (
          <p key={text} className={styles.settingDescription}>{text}</p>
        ))}
      </div>
      <button
        type="button"
        className={`${styles.toggle} ${pressed ? styles.active : ''}`}
        onClick={onToggle}
        aria-pressed={pressed}
        aria-labelledby={id}
      />
    </div>
  );
}

export default function ResearchModeSettings({ settings, onChange }: ResearchModeSettingsProps) {
  const { t } = useTranslation();
  const inputId = useId();
  const isOn = settings.researchMode === true;
  const advanced = resolveResearchModeAdvanced(settings.researchModeAdvanced);
  const isDefault = ADVANCED_KEYS.every((key) => advanced[key] === DEFAULT_RESEARCH_MODE_ADVANCED[key]);
  /** What account names replaced, so switching back off restores it. */
  const modeBeforeAccount = useRef<IdentityDisplayMode>('anonymous');
  const showsAccountNames = settings.identityDisplayMode === 'account';

  const setAdvanced = (key: keyof ResearchModeAdvanced, displayed: number): void => {
    if (!Number.isFinite(displayed)) return;
    const { min, max } = RESEARCH_MODE_LIMITS[key];
    const value = Math.min(max, Math.max(min, displayed / DISPLAY_SCALE[key]));
    const whole = key === 'waitingPeriodDays' ? Math.round(value) : value;
    onChange({ researchModeAdvanced: { ...advanced, [key]: whole } });
  };

  const toggleAccountNames = (): void => {
    if (!showsAccountNames) modeBeforeAccount.current = settings.identityDisplayMode;
    onChange({
      identityDisplayMode: showsAccountNames ? modeBeforeAccount.current : 'account',
      hideUserIdentity: showsAccountNames,
    });
  };

  return (
    <section className={styles.settingsSection}>
      <h2 className={styles.settingsSectionTitle}>{t('researchMode.title')}</h2>

      <ToggleRow
        label={t('researchMode.title')}
        descriptions={[t('researchMode.help1'), t('researchMode.help2')]}
        pressed={isOn}
        onToggle={() => onChange({ researchMode: !isOn })}
      />

      {isOn && (
        <>
          <p className={styles.settingDescription}>{t('researchMode.suggested')}</p>
          <ToggleRow
            label={t('Enable Suggestions')}
            pressed={settings.enableSuggestions}
            onToggle={() => onChange({ enableSuggestions: !settings.enableSuggestions })}
          />
          <ToggleRow
            label={t('Require Google Login')}
            pressed={settings.requireGoogleLogin}
            onToggle={() => onChange({ requireGoogleLogin: !settings.requireGoogleLogin })}
          />
          <ToggleRow
            label={t('researchMode.accountNames')}
            pressed={showsAccountNames}
            onToggle={toggleAccountNames}
          />

          <details>
            <summary className={styles.settingLabel}>{t('Advanced')}</summary>
            <p className={styles.settingDescription}>{t('researchMode.advanced.changeNote')}</p>
            {ADVANCED_KEYS.map((key) => {
              const { min, max, step } = RESEARCH_MODE_LIMITS[key];
              const fieldId = `${inputId}-${key}`;
              const defaultValue = String(toDisplay(key, DEFAULT_RESEARCH_MODE_ADVANCED[key]));

              return (
                <div key={key} className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <label htmlFor={fieldId} className={styles.settingLabel}>
                      {t(`researchMode.advanced.${key}`)}
                    </label>
                    <p id={`${fieldId}-help`} className={styles.settingDescription}>
                      {t(`researchMode.advanced.${key}Help`).replace('{value}', defaultValue)}
                    </p>
                  </div>
                  {/* Uncontrolled while typing: a half-typed number must not be clamped. */}
                  <input
                    key={advanced[key]}
                    id={fieldId}
                    type="number"
                    className={styles.numberInput}
                    min={toDisplay(key, min)}
                    max={toDisplay(key, max)}
                    step={toDisplay(key, step)}
                    defaultValue={toDisplay(key, advanced[key])}
                    onBlur={(e) => {
                      const displayed = e.target.valueAsNumber;
                      if (displayed === toDisplay(key, advanced[key])) return;
                      setAdvanced(key, displayed);
                      e.target.value = String(toDisplay(key, advanced[key]));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    aria-describedby={`${fieldId}-help`}
                  />
                </div>
              );
            })}
            <button
              type="button"
              className={styles.actionButton}
              disabled={isDefault}
              onClick={() => onChange({ researchModeAdvanced: { ...DEFAULT_RESEARCH_MODE_ADVANCED } })}
            >
              {t('researchMode.advanced.reset')}
            </button>
          </details>
        </>
      )}
    </section>
  );
}
