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
  // The dialog has no padding of its own, so a click whose target is the dialog itself landed on the backdrop
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
};
