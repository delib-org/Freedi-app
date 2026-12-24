import React from 'react';
import { PROCESS_TOOL_REGISTRY, type ProcessTool, type StagePurpose } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';

/**
 * ProcessPicture molecule — a small example of a process: its stages, the
 * activity in each, and the goal at the end. Over `.process-picture`
 * (styles/molecules/_process-picture.scss).
 *
 * A picture for newcomers, never the user's own data: it says "For example"
 * and nothing in it can be pressed. It is a table, so a screen reader hears
 * which activity belongs to which stage.
 */

interface ExampleStage {
	purpose: StagePurpose;
	tool: ProcessTool;
}

const EXAMPLE_STAGES: readonly ExampleStage[] = [
	{ purpose: 'collect', tool: 'massConsensus' },
	{ purpose: 'converge', tool: 'join' },
	{ purpose: 'decide', tool: 'sign' },
];

const ProcessPicture: React.FC = () => {
	const { t } = useTranslation();

	return (
		<table className="process-picture">
			<caption className="process-picture__caption">{t('For example')}</caption>
			<thead>
				<tr>
					<th scope="col" className="process-picture__heading">
						{t('Stages')}
					</th>
					<th scope="col" className="process-picture__heading">
						{t('Activities')}
					</th>
				</tr>
			</thead>
			<tbody>
				{EXAMPLE_STAGES.map(({ purpose, tool }) => (
					<tr key={purpose}>
						<th scope="row" className="process-picture__stage">
							{t(`process.purpose.${purpose}`)}
						</th>
						<td className="process-picture__activity">{t(PROCESS_TOOL_REGISTRY[tool].labelKey)}</td>
					</tr>
				))}
				<tr>
					<td colSpan={2} className="process-picture__goal">
						<span className="process-picture__flag" aria-hidden="true">
							⚑
						</span>
						<strong>{t('Goal')}:</strong> {t('Agreed pool rules')}
					</td>
				</tr>
			</tbody>
		</table>
	);
};

export default ProcessPicture;
