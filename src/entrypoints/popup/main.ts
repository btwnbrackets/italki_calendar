import './style.css';
import type { LessonSummary } from '../../shared/lessons';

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

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Filter lessons</h2>
          <p>Use the fields below to narrow the list before exporting.</p>
        </div>
        <button id="refresh" type="button" class="button-secondary">Refresh</button>
      </div>

      <div class="filters">
        <label>
          <span>Teacher</span>
          <input id="teacher-filter" type="search" placeholder="Any teacher" autocomplete="off" />
        </label>
        <label>
          <span>Language</span>
          <input id="language-filter" type="search" placeholder="Any language" autocomplete="off" />
        </label>
        <label>
          <span>From date</span>
          <input id="date-from-filter" type="date" />
        </label>
        <label>
          <span>To date</span>
          <input id="date-to-filter" type="date" />
        </label>
      </div>

      <div class="selection-toolbar">
        <button id="select-visible" type="button" class="button-secondary">Select filtered</button>
        <button id="clear-visible" type="button" class="button-secondary">Clear filtered</button>
      </div>

      <div class="list-header">
        <strong id="selection-count">0 selected</strong>
        <p id="visible-count">0 shown</p>
      </div>
      <div id="lesson-list" class="lesson-list" aria-live="polite"></div>
    </section>

    <button id="download" type="button" disabled>Download selected ICS</button>
    <p class="hint">Load more history in italki calendar, then filter and choose the lessons you want to export.</p>
  </main>
`;

const downloadButton = document.querySelector<HTMLButtonElement>('#download')!;
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!;
const refreshButton = document.querySelector<HTMLButtonElement>('#refresh')!;
const selectVisibleButton = document.querySelector<HTMLButtonElement>('#select-visible')!;
const clearVisibleButton = document.querySelector<HTMLButtonElement>('#clear-visible')!;
const lessonCount = document.querySelector<HTMLElement>('#lesson-count')!;
const captureDetail = document.querySelector<HTMLElement>('#capture-detail')!;
const statusDot = document.querySelector<HTMLElement>('#status-dot')!;
const selectionCount = document.querySelector<HTMLElement>('#selection-count')!;
const visibleCount = document.querySelector<HTMLElement>('#visible-count')!;
const lessonList = document.querySelector<HTMLElement>('#lesson-list')!;
const teacherFilter = document.querySelector<HTMLInputElement>('#teacher-filter')!;
const languageFilter = document.querySelector<HTMLInputElement>('#language-filter')!;
const dateFromFilter = document.querySelector<HTMLInputElement>('#date-from-filter')!;
const dateToFilter = document.querySelector<HTMLInputElement>('#date-to-filter')!;

const state = {
  lessons: [] as LessonSummary[],
  selectedIds: new Set<string>(),
  filters: {
    teacher: '',
    language: '',
    dateFrom: '',
    dateTo: '',
  },
  loading: false,
  hasInitializedSelection: false,
};

teacherFilter.addEventListener('input', () => {
  state.filters.teacher = teacherFilter.value.trim().toLowerCase();
  render();
});

languageFilter.addEventListener('input', () => {
  state.filters.language = languageFilter.value.trim().toLowerCase();
  render();
});

dateFromFilter.addEventListener('change', () => {
  state.filters.dateFrom = dateFromFilter.value;
  render();
});

dateToFilter.addEventListener('change', () => {
  state.filters.dateTo = dateToFilter.value;
  render();
});

selectVisibleButton.addEventListener('click', () => {
  for (const lesson of getVisibleLessons()) {
    state.selectedIds.add(lesson.id);
  }

  render();
});

clearVisibleButton.addEventListener('click', () => {
  for (const lesson of getVisibleLessons()) {
    state.selectedIds.delete(lesson.id);
  }

  render();
});

lessonList.addEventListener('change', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.type !== 'checkbox') return;

  if (target.checked) {
    state.selectedIds.add(target.value);
  } else {
    state.selectedIds.delete(target.value);
  }

  renderCounts();
});

refreshButton.addEventListener('click', async () => {
  refreshButton.disabled = true;
  refreshButton.textContent = 'Loading...';
  await refreshData();
});

downloadButton.addEventListener('click', async () => {
  const selectedIds = state.lessons.filter((lesson) => state.selectedIds.has(lesson.id)).map((lesson) => lesson.id);

  if (selectedIds.length === 0) {
    captureDetail.textContent = 'Select at least one lesson before downloading.';
    renderCounts();
    return;
  }

  downloadButton.disabled = true;
  downloadButton.textContent = 'Preparing...';

  const response = await browser.runtime.sendMessage({ type: 'BUILD_ICS', lessonIds: selectedIds });

  if (response?.ok && response.icsText && response.filename) {
    downloadTextFile(response.icsText, response.filename);
    captureDetail.textContent = `Prepared ${response.count ?? selectedIds.length} lesson${(response.count ?? selectedIds.length) === 1 ? '' : 's'}.`;
  } else {
    captureDetail.textContent = response?.error ?? 'Could not download the calendar file.';
  }

  downloadButton.textContent = 'Download selected ICS';
  await refreshData(false);
});

resetButton.addEventListener('click', async () => {
  resetButton.disabled = true;
  resetButton.textContent = 'Resetting...';

  const response = await browser.runtime.sendMessage({ type: 'RESET_CAPTURED_LESSONS' });

  if (!response?.ok) {
    captureDetail.textContent = response?.error ?? 'Could not reset saved lessons.';
  }

  resetButton.textContent = 'Reset';
  resetButton.disabled = false;
  state.selectedIds.clear();
  state.hasInitializedSelection = false;
  await refreshData();
});

async function refreshData(resetSelection = true) {
  state.loading = true;

  try {
    const [statusResponse, lessonsResponse] = await Promise.all([
      browser.runtime.sendMessage({ type: 'GET_CAPTURE_STATUS' }),
      browser.runtime.sendMessage({ type: 'GET_CAPTURED_LESSONS' }),
    ]);

    const count = statusResponse?.count ?? lessonsResponse?.count ?? 0;
    const lessons = Array.isArray(lessonsResponse?.lessons) ? (lessonsResponse.lessons as LessonSummary[]) : [];

    state.lessons = lessons;
    syncSelection(resetSelection);
    updateStatus(statusResponse, count);
  } catch (error) {
    captureDetail.textContent = error instanceof Error ? error.message : 'Could not load saved lessons.';
  } finally {
    state.loading = false;
    refreshButton.disabled = false;
    refreshButton.textContent = 'Refresh';
    render();
  }
}

function updateStatus(response: any, count: number) {
  downloadButton.disabled = state.selectedIds.size === 0 || count === 0;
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

function syncSelection(resetSelection: boolean) {
  const lessonIds = new Set(state.lessons.map((lesson) => lesson.id));
  state.selectedIds = new Set([...state.selectedIds].filter((id) => lessonIds.has(id)));

  if (state.lessons.length > 0 && !state.hasInitializedSelection && resetSelection) {
    state.selectedIds = new Set(state.lessons.map((lesson) => lesson.id));
    state.hasInitializedSelection = true;
  }

  if (state.lessons.length === 0) {
    state.selectedIds.clear();
    state.hasInitializedSelection = false;
  }
}

function render() {
  renderCounts();
  renderLessonList();
  downloadButton.disabled = state.loading || state.selectedIds.size === 0 || state.lessons.length === 0;
}

function renderCounts() {
  const visibleLessons = getVisibleLessons();
  const selectedVisibleCount = visibleLessons.filter((lesson) => state.selectedIds.has(lesson.id)).length;
  const selectedCount = state.selectedIds.size;

  selectionCount.textContent = selectedCount === 1 ? '1 selected' : `${selectedCount} selected`;
  visibleCount.textContent =
    visibleLessons.length === 1 ? '1 shown' : `${visibleLessons.length} shown${selectedVisibleCount ? `, ${selectedVisibleCount} selected in view` : ''}`;

  selectVisibleButton.disabled = visibleLessons.length === 0;
  clearVisibleButton.disabled = visibleLessons.length === 0;
  downloadButton.disabled = state.loading || selectedCount === 0 || state.lessons.length === 0;
}

function renderLessonList() {
  const visibleLessons = getVisibleLessons();

  if (visibleLessons.length === 0) {
    lessonList.innerHTML = `
      <div class="empty-state">
        <strong>No lessons match these filters.</strong>
        <p>Try widening the teacher, language, or date range.</p>
      </div>
    `;
    return;
  }

  lessonList.innerHTML = visibleLessons
    .map(
      (lesson) => `
        <label class="lesson-item">
          <input type="checkbox" value="${escapeHtml(lesson.id)}" ${state.selectedIds.has(lesson.id) ? 'checked' : ''} />
          <div class="lesson-copy">
            <strong>${escapeHtml(buildLessonTitle(lesson))}</strong>
            <p>${escapeHtml(lesson.startLabel || 'Unknown date')}</p>
            <span>${escapeHtml(buildLessonMeta(lesson))}</span>
          </div>
        </label>
      `,
    )
    .join('');
}

function getVisibleLessons() {
  return state.lessons.filter((lesson) => {
    if (state.filters.teacher && !lesson.teacher.toLowerCase().includes(state.filters.teacher)) {
      return false;
    }

    if (state.filters.language && !lesson.language.toLowerCase().includes(state.filters.language)) {
      return false;
    }

    if (state.filters.dateFrom && lesson.startDateKey < state.filters.dateFrom) {
      return false;
    }

    if (state.filters.dateTo && lesson.startDateKey > state.filters.dateTo) {
      return false;
    }

    return true;
  });
}

function buildLessonTitle(lesson: LessonSummary) {
  const parts = [lesson.teacher];

  if (lesson.language) {
    parts.push(lesson.language);
  }

  return parts.join(' • ');
}

function buildLessonMeta(lesson: LessonSummary) {
  const parts = [];

  if (lesson.courseTitle) {
    parts.push(lesson.courseTitle);
  }

  parts.push(lesson.id);

  return parts.join(' • ');
}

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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

void refreshData();
