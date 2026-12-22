// The Customize panel is a native <dialog>: showModal() gives us the focus trap, Esc to close and focus return.

export const initCustomize = () => {
  const dialog = document.getElementById('customize');
  document.getElementById('customize-open').addEventListener('click', () => dialog.showModal());
  document.getElementById('customize-close').addEventListener('click', () => dialog.close());
  // "Add widgets" opens the panel at the widget options. If the link disappears (a widget got turned on),
  // focus goes back to the Customize button instead of being lost.
  const addWidgets = document.getElementById('add-widgets');
  addWidgets.addEventListener('click', () => {
    dialog.addEventListener(
      'close',
      () => {
        if (addWidgets.hidden) document.getElementById('customize-open').focus();
      },
      { once: true },
    );
    dialog.showModal();
    dialog.querySelector('[data-widget]')?.focus();
  });
  // An empty "+" tile opens the panel at the shortcut options. The tile is rebuilt on every render,
  // so focus returns to the Customize button rather than to a node that no longer exists.
  document.getElementById('shortcut-list').addEventListener('click', (event) => {
    if (!event.target.closest('[data-add-shortcut]')) return;
    dialog.addEventListener('close', () => document.getElementById('customize-open').focus(), { once: true });
    dialog.showModal();
    dialog.querySelector('[data-pref=shortcuts]')?.focus();
  });
  // Panel colour drop-down. Arrow keys preview schemes with the list open; a click, Enter, Space or Esc closes it.
  const picker = document.getElementById('scheme-picker');
  const closePicker = () => {
    picker.open = false;
    picker.querySelector('summary').focus();
  };
  picker.addEventListener('click', (event) => {
    // detail is 0 for the clicks that arrow keys generate; wait a tick so the label can check its radio first
    if (event.detail > 0 && event.target.closest('label')) setTimeout(closePicker);
  });
  picker.addEventListener('keydown', (event) => {
    if (!picker.open || !['Escape', 'Enter', ' '].includes(event.key) || (event.key !== 'Escape' && event.target.type !== 'radio')) return;
    event.preventDefault(); // Esc closes the list, not the whole panel
    closePicker();
  });
  dialog.addEventListener('click', (event) => {
    if (!picker.contains(event.target)) picker.open = false;
  });
  dialog.addEventListener('close', () => {
    picker.open = false;
  });
  // The dialog has no padding of its own, so a click whose target is the dialog itself landed on the backdrop
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
};
