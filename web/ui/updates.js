const checkMessages = {
  upToDate: 'You’re up to date.',
  installerPending: 'The new version’s installer for this platform is still pending.',
  noRelease: 'No stable release is available yet.',
  rateLimited: 'GitHub is temporarily limiting checks. Try again later.',
  unavailable: 'Couldn’t check for updates. Try again later.',
};

export function setupUpdates(api) {
  const credit = document.getElementById('made-by-link');
  const notice = document.getElementById('update-available');
  const check = document.getElementById('qs-check-updates');
  const feedback = document.getElementById('qs-update-status');

  function render({ status, version }) {
    const available = status === 'available';
    credit.hidden = available;
    notice.hidden = !available;
    if (available) notice.textContent = `↑ Update available · ${version}`;
  }

  // Subscribe before reading the current state so an early launch check is
  // shown even if it finished before this page was ready.
  async function observe() {
    let received = false;
    await api.onUpdateStatus((status) => {
      received = true;
      render(status);
    });
    const current = await api.updateStatus();
    if (!received) render(current);
  }
  observe().catch(() => {}); // Manual checks still work if the listener fails.

  credit.addEventListener('click', () => api.openAuthor());
  notice.addEventListener('click', () => {
    api.openUpdateRelease().catch(() => {});
  });

  check.addEventListener('click', async () => {
    check.disabled = true;
    feedback.hidden = false;
    feedback.textContent = 'Checking for updates…';
    try {
      const result = await api.checkForUpdates();
      render(result);
      feedback.textContent = result.status === 'available'
        ? `${result.version} is available. Open it from the main panel.`
        : checkMessages[result.status] ?? checkMessages.unavailable;
    } catch {
      feedback.textContent = checkMessages.unavailable;
    } finally {
      check.disabled = false;
    }
  });
}
