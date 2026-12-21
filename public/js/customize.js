// The Customize panel is a native <dialog>: showModal() gives us the focus trap, Esc to close and focus return.

export const initCustomize = () => {
  const dialog = document.getElementById('customize');
  document.getElementById('customize-open').addEventListener('click', () => dialog.showModal());
  document.getElementById('customize-close').addEventListener('click', () => dialog.close());
  // The dialog has no padding of its own, so a click whose target is the dialog itself landed on the backdrop
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
};
