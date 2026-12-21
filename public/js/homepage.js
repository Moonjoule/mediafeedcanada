// Show this site's real address (works on a custom domain too) and offer a copy button.
const url = new URL('./', location.href).href;
document.getElementById('page-url').textContent = url;

const button = document.getElementById('copy-url');
const status = document.getElementById('copy-status');

if (navigator.clipboard?.writeText) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Address copied.';
    } catch {
      status.textContent = 'Could not copy automatically. Select the address and copy it yourself.';
    }
  });
}
