/**
 * @jest-environment jsdom
 */

import { render, screen } from '@testing-library/react';
import { buildSurveyAccess } from '@freedi/shared-types';
import type { Survey } from '@/types/survey';
import SurveyEditView from '../SurveyEditView';

const mockRoster = jest.fn();

jest.mock('@/hooks/useSurveyAdmins', () => ({ useSurveyAdmins: () => mockRoster() }));
jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('../SurveyForm', () => ({ __esModule: true, default: () => null }));
jest.mock('../SurveyShare', () => ({ __esModule: true, default: () => null }));
jest.mock('../SurveyStatusManager', () => ({ __esModule: true, default: () => null }));
jest.mock('../SurveyResults', () => ({ __esModule: true, default: () => null }));
jest.mock('../SurveyAdminsPanel', () => ({ __esModule: true, default: () => null }));

const survey = { surveyId: 's1', title: 'Secret survey', status: 'draft' } as Survey;
const roster = { access: null, isLoading: false, hasNoAccess: false };

describe('SurveyEditView access', () => {
  it('shows the no-access screen and nothing of the survey', () => {
    mockRoster.mockReturnValue({ ...roster, hasNoAccess: true });
    render(<SurveyEditView survey={survey} />);

    expect(screen.getByText('surveyNoAccessTitle')).toBeTruthy();
    expect(screen.queryByText('Secret survey')).toBeNull();
    expect(screen.queryByText('results')).toBeNull();
  });

  it('shows nothing of the survey while access is still unknown', () => {
    mockRoster.mockReturnValue({ ...roster, isLoading: true });
    render(<SurveyEditView survey={survey} />);

    expect(screen.queryByText('Secret survey')).toBeNull();
  });

  it('keeps the survey on screen while the roster refreshes', () => {
    mockRoster.mockReturnValue({ ...roster, isLoading: true, access: buildSurveyAccess('owner') });
    render(<SurveyEditView survey={survey} />);

    expect(screen.getByText('Secret survey')).toBeTruthy();
    expect(screen.getByText('editSurvey')).toBeTruthy();
  });
});
