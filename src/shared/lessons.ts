export type LessonRecord = Record<string, unknown>;

export type LessonSummary = {
  id: string;
  teacher: string;
  language: string;
  courseTitle: string;
  startValue: string;
  startTimestamp: number;
  startDateKey: string;
  startLabel: string;
  searchText: string;
};

export function summarizeLesson(lesson: LessonRecord): LessonSummary {
  const id = getLessonKey(lesson);
  const teacher = getLessonTeacher(lesson);
  const language = getLessonLanguage(lesson);
  const courseTitle = getLessonCourseTitle(lesson);
  const startValue = getLessonStartValue(lesson);
  const startTimestamp = getDateTimestamp(startValue) ?? 0;
  const startDateKey = toDateKey(startTimestamp);
  const startLabel = formatDateTime(startTimestamp);
  const searchText = [teacher, language, courseTitle, startLabel, startDateKey].join(' ').toLowerCase();

  return {
    id,
    teacher,
    language,
    courseTitle,
    startValue,
    startTimestamp,
    startDateKey,
    startLabel,
    searchText,
  };
}

export function sortLessonsByStart(left: LessonRecord | LessonSummary, right: LessonRecord | LessonSummary) {
  return getLessonStartTimestamp(left) - getLessonStartTimestamp(right);
}

export function getLessonKey(lesson: LessonRecord) {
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

export function getLessonTeacher(lesson: LessonRecord) {
  return (
    firstString(lesson, ['teacher_nickname']) ||
    firstString(lesson, ['teacher_name', 'teacherName', 'tutor_name', 'tutorName']) ||
    nestedString(lesson, ['teacher', 'nickname']) ||
    nestedString(lesson, ['teacher', 'name']) ||
    nestedString(lesson, ['tutor', 'name']) ||
    'Teacher'
  );
}

export function getLessonLanguage(lesson: LessonRecord) {
  return (
    firstString(lesson, ['session_language']) ||
    firstString(lesson, ['language_name', 'languageName', 'language']) ||
    nestedString(lesson, ['language', 'name'])
  );
}

export function getLessonCourseTitle(lesson: LessonRecord) {
  return (
    firstString(lesson, ['course_title', 'courseTitle', 'lesson_type', 'lessonType', 'title']) ||
    nestedString(lesson, ['lesson', 'title'])
  );
}

export function getLessonStartValue(lesson: LessonRecord) {
  return firstString(lesson, [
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
}

export function getLessonEndValue(lesson: LessonRecord) {
  return firstString(lesson, [
    'session_end_time',
    'end_time',
    'endTime',
    'end_at',
    'endAt',
    'finish_time',
    'finishTime',
  ]);
}

export function getLessonStartTimestamp(lesson: LessonRecord | LessonSummary) {
  if (isLessonSummary(lesson)) return lesson.startTimestamp;
  return getDateTimestamp(getLessonStartValue(lesson)) ?? 0;
}

export function firstString(record: LessonRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number') return String(value);
  }

  return '';
}

export function nestedString(record: LessonRecord, path: string[]) {
  const value = getPath(record, path);
  if (typeof value === 'string' && value.trim()) return value;
  if (typeof value === 'number') return String(value);
  return '';
}

export function getDateTimestamp(value: string) {
  return parseDate(value)?.getTime() ?? null;
}

export function parseDate(value: string) {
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

export function formatDateUtc(value: string) {
  const date = parseDate(value);

  if (!date) {
    throw new Error(`Invalid lesson date: ${value}`);
  }

  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function safeFormatDateUtc(value: string) {
  try {
    return formatDateUtc(value);
  } catch {
    return '';
  }
}

export function toDateKey(value: number) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function formatDateTime(value: number) {
  if (!value) return '';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function getPath(value: unknown, path: string[]) {
  return path.reduce<unknown>((current, key) => {
    if (!current || typeof current !== 'object') return undefined;
    return (current as Record<string, unknown>)[key];
  }, value);
}

function stableLessonId(lesson: LessonRecord) {
  const raw = JSON.stringify(lesson);
  let hash = 0;

  for (let index = 0; index < raw.length; index += 1) {
    hash = (hash * 31 + raw.charCodeAt(index)) >>> 0;
  }

  return `lesson-${hash.toString(16)}`;
}

function isLessonSummary(value: LessonRecord | LessonSummary): value is LessonSummary {
  return typeof (value as LessonSummary).startTimestamp === 'number';
}
