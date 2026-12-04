import { fireEvent, render, screen } from '@testing-library/react';
import { useTapMenus } from '../useTapMenus';

function Page() {
  useTapMenus();

  return (
    <>
      <button type="button">elsewhere</button>
      <div data-sentence="" data-testid="outer">
        <p>outer text</p>
        <div data-sentence="" data-testid="inner">
          <p>inner text</p>
          <button type="button">vote</button>
        </div>
      </div>
    </>
  );
}

describe('useTapMenus', () => {
  it('shows one menu at a time, and hides it on a second tap', () => {
    render(<Page />);
    fireEvent.click(screen.getByText('outer text'));
    expect(screen.getByTestId('outer').hasAttribute('data-tapped')).toBe(true);
    fireEvent.click(screen.getByText('inner text'));
    expect(screen.getByTestId('outer').hasAttribute('data-tapped')).toBe(false);
    expect(screen.getByTestId('inner').hasAttribute('data-tapped')).toBe(true);
    fireEvent.click(screen.getByText('inner text'));
    expect(screen.getByTestId('inner').hasAttribute('data-tapped')).toBe(false);
  });

  it('keeps the menu when one of its controls is used', () => {
    render(<Page />);
    fireEvent.click(screen.getByText('inner text'));
    fireEvent.click(screen.getByText('vote'));
    expect(screen.getByTestId('inner').hasAttribute('data-tapped')).toBe(true);
  });

  it('lets the menu close on a click elsewhere', () => {
    render(<Page />);
    fireEvent.click(screen.getByText('inner text'));
    fireEvent.click(document.body);
    expect(document.querySelector('[data-tapped]')).toBeNull();
  });

  it('lets the menu close on a control elsewhere', () => {
    render(<Page />);
    fireEvent.click(screen.getByText('inner text'));
    fireEvent.click(screen.getByText('elsewhere'));
    expect(document.querySelector('[data-tapped]')).toBeNull();
  });
});
