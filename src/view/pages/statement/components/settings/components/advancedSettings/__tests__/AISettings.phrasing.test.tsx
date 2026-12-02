import { fireEvent, render, screen } from '@testing-library/react';
import { Statement, StatementSettings, StatementType } from '@freedi/shared-types';
import AISettings from '../AISettings';

jest.mock('@/controllers/hooks/useTranslation', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/controllers/hooks/reduxHooks', () => ({ useAppSelector: () => undefined }));
jest.mock('@/redux/statements/statementsSlice', () => ({
	statementSubscriptionSelector: () => () => undefined,
}));
jest.mock('../GroupingSettings', () => ({ __esModule: true, default: () => null }));
jest.mock('../MapControlCard', () => ({ __esModule: true, default: () => null }));

const TOGGLE = 'phrasing-help-toggle';

function renderSettings(settings: StatementSettings, statementType = StatementType.question) {
	const handleSettingChange = jest.fn();
	render(
		<AISettings
			statement={{ statementId: 'q1', statementType } as Statement}
			settings={settings}
			handleSettingChange={handleSettingChange}
			part="ai"
		/>,
	);

	return handleSettingChange;
}

describe('AISettings: Phrasing help', () => {
	it('shows on when the setting was never written', () => {
		renderSettings({} as StatementSettings);

		expect(screen.getByTestId(TOGGLE)).toBeChecked();
		expect(screen.getByText('phrasing.name')).toBeInTheDocument();
		expect(screen.getByText('phrasing.settingDesc')).toBeInTheDocument();
	});

	it('shows off only for an explicit false', () => {
		renderSettings({ enableAIImprovement: false } as StatementSettings);

		expect(screen.getByTestId(TOGGLE)).not.toBeChecked();
	});

	it('is the first toggle under "When people submit"', () => {
		renderSettings({} as StatementSettings);
		const toggles = screen.getAllByRole('checkbox');

		expect(toggles.indexOf(screen.getByTestId(TOGGLE))).toBe(1);
		expect(toggles[0]).toHaveAccessibleName('Enable similarity detection');
	});

	it('turning it off writes an explicit false on the question', () => {
		const handleSettingChange = renderSettings({} as StatementSettings);

		fireEvent.click(screen.getByTestId(TOGGLE));

		expect(handleSettingChange).toHaveBeenCalledWith('enableAIImprovement', false);
	});

	it('is not shown on a space', () => {
		renderSettings({} as StatementSettings, StatementType.group);

		expect(screen.queryByTestId(TOGGLE)).not.toBeInTheDocument();
	});
});
