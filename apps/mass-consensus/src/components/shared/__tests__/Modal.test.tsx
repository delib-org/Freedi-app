/**
 * @jest-environment jsdom
 */

import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Modal from '../Modal';

/** A dialog whose "Back" swaps it for a second dialog with a text field, in one step. */
function TwoDialogs() {
  const [open, setOpen] = useState<'none' | 'choice' | 'edit'>('none');

  return (
    <>
      <button onClick={() => setOpen('choice')}>opener</button>
      {open === 'choice' && (
        <Modal isOpen onClose={() => setOpen('none')} title="Choice">
          <button onClick={() => setOpen('edit')}>back to edit</button>
        </Modal>
      )}
      {open === 'edit' && (
        <Modal isOpen onClose={() => setOpen('none')} title="Edit" closeLabel="Close">
          <textarea autoFocus data-autofocus aria-label="answer" />
        </Modal>
      )}
    </>
  );
}

function openChoice(): HTMLElement {
  const opener = screen.getByText('opener');
  opener.focus();
  fireEvent.click(opener);

  return opener;
}

describe('Modal focus', () => {
  it('moves focus into the dialog on open and hands it back on close', () => {
    render(<TwoDialogs />);
    const opener = openChoice();

    expect(screen.getByRole('dialog')).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(opener).toHaveFocus();
  });

  it('leaves focus in the field of a dialog that replaces it', () => {
    render(<TwoDialogs />);
    openChoice();

    fireEvent.click(screen.getByText('back to edit'));

    expect(screen.getByLabelText('answer')).toHaveFocus();
  });

  it('focuses the marked field even when nothing focused it yet', () => {
    render(
      <Modal isOpen onClose={() => undefined} title="Edit">
        <input aria-label="first" />
        <textarea data-autofocus aria-label="answer" />
      </Modal>,
    );

    expect(screen.getByLabelText('answer')).toHaveFocus();
  });

  it('does not hand focus to an element that is gone', () => {
    render(<TwoDialogs />);
    openChoice();
    fireEvent.click(screen.getByText('back to edit'));

    // The edit dialog was opened from a button that no longer exists
    fireEvent.click(screen.getByLabelText('Close'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });
});
