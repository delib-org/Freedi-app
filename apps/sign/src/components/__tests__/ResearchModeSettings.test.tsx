import { fireEvent, render, screen } from '@testing-library/react';
import ResearchModeSettings from '../../../app/doc/[statementId]/admin/settings/ResearchModeSettings';

jest.mock('@freedi/shared-i18n/next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const off = {
  enableSuggestions: false,
  requireGoogleLogin: false,
  hideUserIdentity: true,
  identityDisplayMode: 'anonymous' as const,
};
const on = { ...off, researchMode: true };
const onChange = jest.fn();

beforeEach(() => onChange.mockClear());

describe('ResearchModeSettings', () => {
  it('is off by default and shows only its own switch', () => {
    render(<ResearchModeSettings settings={off} onChange={onChange} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
  });

  it('turning on changes nothing else', () => {
    render(<ResearchModeSettings settings={off} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.title' }));
    expect(onChange).toHaveBeenCalledWith({ researchMode: true });
  });

  it('offers each suggested setting on its own', () => {
    render(<ResearchModeSettings settings={on} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Enable Suggestions' }));
    expect(onChange).toHaveBeenLastCalledWith({ enableSuggestions: true });
    fireEvent.click(screen.getByRole('button', { name: 'researchMode.accountNames' }));
    expect(onChange).toHaveBeenLastCalledWith({ identityDisplayMode: 'account', hideUserIdentity: false });
  });

  it('shows certainty as a percentage, stores a fraction and clamps', () => {
    render(<ResearchModeSettings settings={on} onChange={onChange} />);
    const input = screen.getByLabelText('researchMode.advanced.closureThreshold') as HTMLInputElement;
    expect(input.value).toBe('90');
    fireEvent.change(input, { target: { value: '95' } });
    fireEvent.blur(input);
    expect(onChange.mock.calls[0][0].researchModeAdvanced.closureThreshold).toBeCloseTo(0.95);
    fireEvent.change(input, { target: { value: '500' } });
    fireEvent.blur(input);
    expect(onChange.mock.calls[1][0].researchModeAdvanced.closureThreshold).toBe(0.99);
  });

  it('ignores an emptied number and keeps the stored one', () => {
    render(<ResearchModeSettings settings={on} onChange={onChange} />);
    const input = screen.getByLabelText('researchMode.advanced.refutationWeight') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('4');
  });

  it('switching account names off restores the mode it replaced', () => {
    const form = { ...on, identityDisplayMode: 'form' as const };
    const { rerender } = render(<ResearchModeSettings settings={form} onChange={onChange} />);
    const toggle = screen.getByRole('button', { name: 'researchMode.accountNames' });
    fireEvent.click(toggle);
    rerender(<ResearchModeSettings settings={{ ...form, ...onChange.mock.calls[0][0] }} onChange={onChange} />);
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenLastCalledWith({ identityDisplayMode: 'form', hideUserIdentity: true });
  });
});
