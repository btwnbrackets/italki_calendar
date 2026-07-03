import {
  getLessonCourseTitle,
  getLessonEndValue,
  getLessonKey,
  getLessonLanguage,
  getLessonStartValue,
  getLessonTeacher,
  safeFormatDateUtc,
  sortLessonsByStart,
  summarizeLesson,
} from '../shared/lessons';

type LessonRecord = Record<string, unknown>;

type LessonStore = {
  lessonsById: Record<string, LessonRecord>;
  lastCapturedAt: string | null;
  lastAddedCount: number;
  lastSeenCount: number;
};

const lessonStoreKey = 'italkiLessonStore';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'CALENDAR_LESSONS_CAPTURED') {
      saveLessons(message.payload, message.capturedAt).then((result) => {
        sendResponse({ ok: true, ...result });
      });
      return true;
    }

    if (message?.type === 'GET_CAPTURE_STATUS') {
      getLessonStore().then((store) => {
        sendResponse({
          ok: true,
          count: Object.keys(store.lessonsById).length,
          capturedAt: store.lastCapturedAt,
          lastAddedCount: store.lastAddedCount,
          lastSeenCount: store.lastSeenCount,
        });
      });
      return true;
    }

    if (message?.type === 'GET_CAPTURED_LESSONS') {
      getLessonStore().then((store) => {
        const lessons = Object.values(store.lessonsById).sort(sortLessonsByStart).map(summarizeLesson);

        sendResponse({
          ok: true,
          lessons,
          count: lessons.length,
        });
      });
      return true;
    }

    if (message?.type === 'BUILD_ICS') {
      buildIcsResponse(Array.isArray(message.lessonIds) ? message.lessonIds : undefined)
        .then(sendResponse)
        .catch((error) => {
          sendResponse({ ok: false, error: error instanceof Error ? error.message : 'ICS generation failed.' });
        });
      return true;
    }

    if (message?.type === 'RESET_CAPTURED_LESSONS') {
      resetLessonStore()
        .then(() => {
          sendResponse({ ok: true });
        })
        .catch((error) => {
          sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Could not reset saved lessons.' });
        });
      return true;
    }
  });
});

async function saveLessons(payload: unknown, capturedAt: string) {
  const capturedLessons = extractLessons(payload);
  const store = await getLessonStore();
  let addedCount = 0;

  for (const lesson of capturedLessons) {
    const lessonKey = getLessonKey(lesson);

    if (!store.lessonsById[lessonKey]) {
      addedCount += 1;
    }

    store.lessonsById[lessonKey] = lesson;
  }

  store.lastCapturedAt = capturedAt;
  store.lastAddedCount = addedCount;
  store.lastSeenCount = capturedLessons.length;

  await browser.storage.local.set({ [lessonStoreKey]: store });

  return {
    addedCount,
    seenCount: capturedLessons.length,
    totalCount: Object.keys(store.lessonsById).length,
  };
}

async function getLessonStore(): Promise<LessonStore> {
  const stored = await browser.storage.local.get(lessonStoreKey);
  const existing = stored[lessonStoreKey] as LessonStore | undefined;

  return {
    lessonsById: existing?.lessonsById ?? {},
    lastCapturedAt: existing?.lastCapturedAt ?? null,
    lastAddedCount: existing?.lastAddedCount ?? 0,
    lastSeenCount: existing?.lastSeenCount ?? 0,
  };
}

async function buildIcsResponse(lessonIds?: string[]) {
  const store = await getLessonStore();
  const allLessons = Object.values(store.lessonsById);

  if (allLessons.length === 0) {
    return { ok: false, error: 'No captured lessons yet.' };
  }

  const filteredLessons = filterLessonsByIds(allLessons, lessonIds);

  if (filteredLessons.length === 0) {
    return { ok: false, error: 'No lessons matched the current selection.' };
  }

  const icsText = buildIcs(filteredLessons);
  const date = new Date().toISOString().slice(0, 10);
  const suffix = lessonIds && lessonIds.length !== allLessons.length ? `-${filteredLessons.length}` : '';

  return {
    ok: true,
    count: filteredLessons.length,
    filename: `italki-lessons-${date}${suffix}.ics`,
    icsText,
  };
}

async function resetLessonStore() {
  await browser.storage.local.set({
    [lessonStoreKey]: {
      lessonsById: {},
      lastCapturedAt: null,
      lastAddedCount: 0,
      lastSeenCount: 0,
    } satisfies LessonStore,
  });
}

function extractLessons(payload: unknown): LessonRecord[] {
  const directCandidates = [
    getPath(payload, ['data', 'lessons']),
    getPath(payload, ['data', 'list']),
    getPath(payload, ['data', 'items']),
    getPath(payload, ['data']),
    getPath(payload, ['lessons']),
    getPath(payload, ['items']),
    getPath(payload, ['list']),
  ];

  for (const candidate of directCandidates) {
    if (isLessonArray(candidate)) return candidate;
  }

  return findFirstLessonArray(payload) ?? [];
}

function getPath(value: unknown, path: string[]) {
  return path.reduce<unknown>((current, key) => {
    if (!current || typeof current !== 'object') return undefined;
    return (current as Record<string, unknown>)[key];
  }, value);
}

function findFirstLessonArray(value: unknown, depth = 0): LessonRecord[] | null {
  if (depth > 6 || !value || typeof value !== 'object') return null;
  if (isLessonArray(value)) return value;

  for (const child of Object.values(value)) {
    const found = findFirstLessonArray(child, depth + 1);
    if (found) return found;
  }

  return null;
}

function isLessonArray(value: unknown): value is LessonRecord[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.every((item) => item && typeof item === 'object') && value.some(hasLessonLikeFields);
}

function hasLessonLikeFields(value: unknown) {
  if (!value || typeof value !== 'object') return false;

  const keys = Object.keys(value as Record<string, unknown>).map((key) => key.toLowerCase());
  return keys.some((key) => key.includes('lesson') || key.includes('teacher') || key.includes('start'));
}

function filterLessonsByIds(lessons: LessonRecord[], lessonIds?: string[]) {
  if (!lessonIds || lessonIds.length === 0) return lessons;

  const selectedIds = new Set(lessonIds);
  return lessons.filter((lesson) => selectedIds.has(getLessonKey(lesson)));
}

function buildIcs(lessons: LessonRecord[]) {
  const sortedLessons = [...lessons].sort(sortLessonsByStart);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//italki lesson calendar exporter//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const lesson of sortedLessons) {
    const start = getLessonStartValue(lesson);
    const end = getLessonEndValue(lesson);

    if (!start) continue;

    const teacher = getLessonTeacher(lesson);
    const language = getLessonLanguage(lesson);
    const id = getLessonKey(lesson);
    const title = `italki Lesson: ${language || 'lesson'} - ${teacher}`;
    const startUtc = safeFormatDateUtc(start);
    const endUtc = end ? safeFormatDateUtc(end) : '';
    const lessonUrl = `https://www.italki.com/lesson/session/${encodeURIComponent(id)}`;

    if (!startUtc) continue;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeIcs(id)}@italki-exporter`);
    lines.push(`DTSTAMP:${formatDateUtc(new Date().toISOString())}`);
    lines.push(`DTSTART:${startUtc}`);
    if (endUtc) lines.push(`DTEND:${endUtc}`);
    lines.push('TRANSP:TRANSPARENT');
    lines.push(`SUMMARY:${escapeIcs(title)}`);
    lines.push('LOCATION:italki.com');
    lines.push(`URL:${escapeIcs(lessonUrl)}`);
    lines.push(`DESCRIPTION:${escapeIcs(buildDescription(lesson, teacher, language))}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function buildDescription(lesson: LessonRecord, teacher: string, language: string) {
  const sessionId = getLessonKey(lesson);
  const courseTitle = getLessonCourseTitle(lesson);
  const teacherId = firstString(lesson, ['teacher_id', 'teacherId']);
  const teacherUrl = teacherId ? `https://www.italki.com/teacher/${teacherId}` : '';
  const classroom = firstString(lesson, ['im_type', 'classroom']);
  const lessonUrl = `https://www.italki.com/lesson/session/${encodeURIComponent(sessionId)}`;
  const teacherLine = teacherUrl ? `${teacher} (${teacherUrl})` : teacher;
  const parts = [
    `Session ID: ${sessionId}`,
    `Course /Service: ${courseTitle}`,
    `Teacher: ${teacherLine}`,
    `Classroom: ${classroom}`,
    `URL: ${lessonUrl}`,
  ];

  if (language) parts.splice(1, 0, `Language: ${language}`);

  return parts.join('\n');
}

function firstString(record: LessonRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number') return String(value);
  }

  return '';
}

function formatDateUtc(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid lesson date: ${value}`);
  }

  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcs(value = '') {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}
