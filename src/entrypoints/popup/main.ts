import './style.css';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main>
    <header>
      <div class="header-row">
        <div>
          <p class="eyebrow">italki exporter</p>
          <h1>Lesson calendar file</h1>
        </div>
        <button id="reset" type="button" class="button-secondary">Reset</button>
      </div>
    </header>

    <section class="status" aria-live="polite">
      <span class="status-dot" id="status-dot"></span>
      <div>
        <strong id="lesson-count">Checking...</strong>
        <p id="capture-detail">Open your italki calendar page to capture lesson data.</p>
      </div>
    </section>

    <button id="download" type="button" disabled>Download ICS</button>
    <p class="hint">Change date ranges in italki calendar; each loaded batch is added once.</p>
  </main>
`;

const downloadButton = document.querySelector<HTMLButtonElement>('#download')!;
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!;
const lessonCount = document.querySelector<HTMLElement>('#lesson-count')!;
const captureDetail = document.querySelector<HTMLElement>('#capture-detail')!;
const statusDot = document.querySelector<HTMLElement>('#status-dot')!;

async function refreshStatus() {
  const response = await browser.runtime.sendMessage({ type: 'GET_CAPTURE_STATUS' });
  const count = response?.count ?? 0;

  downloadButton.disabled = count === 0;
  resetButton.disabled = count === 0;
  statusDot.classList.toggle('ready', count > 0);
  lessonCount.textContent = count === 1 ? '1 lesson captured' : `${count} lessons captured`;

  if (response?.capturedAt) {
    const seen = response.lastSeenCount ?? 0;
    const added = response.lastAddedCount ?? 0;
    captureDetail.textContent = `Last page: ${seen} seen, ${added} new. ${new Date(response.capturedAt).toLocaleString()}.`;
  } else {
    captureDetail.textContent = 'Open your italki calendar page to capture lesson data.';
  }
}

downloadButton.addEventListener('click', async () => {
  downloadButton.disabled = true;
  downloadButton.textContent = 'Preparing...';

  const response = await browser.runtime.sendMessage({ type: 'BUILD_ICS' });

  if (response?.ok && response.icsText && response.filename) {
    downloadTextFile(response.icsText, response.filename);
  } else {
    captureDetail.textContent = response?.error ?? 'Could not download the calendar file.';
  }

  downloadButton.textContent = 'Download ICS';
  await refreshStatus();
});

resetButton.addEventListener('click', async () => {
  resetButton.disabled = true;
  resetButton.textContent = 'Resetting...';

  const response = await browser.runtime.sendMessage({ type: 'RESET_CAPTURED_LESSONS' });

  if (!response?.ok) {
    captureDetail.textContent = response?.error ?? 'Could not reset saved lessons.';
  }

  resetButton.textContent = 'Reset';
  await refreshStatus();
});

function downloadTextFile(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

refreshStatus();
