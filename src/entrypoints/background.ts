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

    if (message?.type === 'BUILD_ICS') {
      buildIcsResponse()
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

type LessonStore = {
  lessonsById: Record<string, Lesson>;
  lastCapturedAt: string | null;
  lastAddedCount: number;
  lastSeenCount: number;
};

type Lesson = Record<string, unknown>;

const lessonStoreKey = 'italkiLessonStore';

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

async function buildIcsResponse() {
  const store = await getLessonStore();
  const lessons = Object.values(store.lessonsById);

  if (lessons.length === 0) {
    return { ok: false, error: 'No captured lessons yet.' };
  }

  const icsText = buildIcs(lessons);
  const date = new Date().toISOString().slice(0, 10);

  return {
    ok: true,
    count: lessons.length,
    filename: `italki-lessons-${date}.ics`,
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

function extractLessons(payload: unknown): Lesson[] {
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

function findFirstLessonArray(value: unknown, depth = 0): Lesson[] | null {
  if (depth > 6 || !value || typeof value !== 'object') return null;
  if (isLessonArray(value)) return value;

  for (const child of Object.values(value)) {
    const found = findFirstLessonArray(child, depth + 1);
    if (found) return found;
  }

  return null;
}

function isLessonArray(value: unknown): value is Lesson[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.every((item) => item && typeof item === 'object') && value.some(hasLessonLikeFields);
}

function hasLessonLikeFields(value: unknown) {
  if (!value || typeof value !== 'object') return false;

  const keys = Object.keys(value as Record<string, unknown>).map((key) => key.toLowerCase());
  return keys.some((key) => key.includes('lesson') || key.includes('teacher') || key.includes('start'));
}

function buildIcs(lessons: Lesson[]) {
  const sortedLessons = [...lessons].sort(compareLessonsByStart);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//italki lesson calendar exporter//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const lesson of sortedLessons) {
    const start = firstString(lesson, [
      'session_start_time',
      'start_time',
      'startTime',
      'start_at',
      'startAt',
      'lesson_time',
      'lessonTime',
      'begin_time',
      'beginTime',
      'datetime',
      'date',
    ]);
    const end = firstString(lesson, [
      'session_end_time',
      'end_time',
      'endTime',
      'end_at',
      'endAt',
      'finish_time',
      'finishTime',
    ]);

    if (!start) continue;

    const teacher =
      firstString(lesson, ['teacher_nickname']) ||
      firstString(lesson, ['teacher_name', 'teacherName', 'tutor_name', 'tutorName']) ||
      nestedString(lesson, ['teacher', 'nickname']) ||
      nestedString(lesson, ['teacher', 'name']) ||
      nestedString(lesson, ['tutor', 'name']) ||
      'Teacher';
    const language =
      firstString(lesson, ['session_language']) ||
      firstString(lesson, ['language_name', 'languageName', 'language']) ||
      nestedString(lesson, ['language', 'name']);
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

function firstString(record: Lesson, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number') return String(value);
  }

  return '';
}

function getLessonKey(lesson: Lesson) {
  return firstString(lesson, [
    'id',
    'session_id',
    'lesson_id',
    'lessonId',
    'order_id',
    'orderId',
    'reservation_id',
    'reservationId',
    'booking_id',
    'bookingId',
  ]) || stableLessonId(lesson);
}

function compareLessonsByStart(left: Lesson, right: Lesson) {
  return getLessonStartTime(left) - getLessonStartTime(right);
}

function getLessonStartTime(lesson: Lesson) {
  const start = firstString(lesson, [
    'session_start_time',
    'start_time',
    'startTime',
    'start_at',
    'startAt',
    'lesson_time',
    'lessonTime',
    'begin_time',
    'beginTime',
    'datetime',
    'date',
  ]);

  return getDateTimestamp(start) ?? 0;
}

function nestedString(record: Lesson, path: string[]) {
  const value = getPath(record, path);
  if (typeof value === 'string' && value.trim()) return value;
  if (typeof value === 'number') return String(value);
  return '';
}

function stableLessonId(lesson: Lesson) {
  const raw = JSON.stringify(lesson);
  let hash = 0;

  for (let index = 0; index < raw.length; index += 1) {
    hash = (hash * 31 + raw.charCodeAt(index)) >>> 0;
  }

  return `lesson-${hash.toString(16)}`;
}

function buildDescription(lesson: Lesson, teacher: string, language: string) {
  const sessionId = getLessonKey(lesson);
  const courseTitle =
    firstString(lesson, ['course_title', 'courseTitle', 'lesson_type', 'lessonType', 'title']) ||
    nestedString(lesson, ['lesson', 'title']);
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

function formatDateUtc(value: string) {
  const date = parseDate(value);

  if (!date) {
    throw new Error(`Invalid lesson date: ${value}`);
  }

  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function getDateTimestamp(value: string) {
  return parseDate(value)?.getTime() ?? null;
}

function parseDate(value: string) {
  const numericValue = Number(value);
  const date =
    /^\d+$/.test(value) && value.length <= 10
      ? new Date(numericValue * 1000)
      : /^\d+$/.test(value)
        ? new Date(numericValue)
        : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

function safeFormatDateUtc(value: string) {
  try {
    return formatDateUtc(value);
  } catch {
    return '';
  }
}

function escapeIcs(value = '') {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}
