import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const contractsRoot = new URL('../../../shared/api-contracts/', import.meta.url);
// Learning and Listening own the lessons. Progress only knows how an ID names its skill,
// so a new lesson can be saved without changing or redeploying this service.
const lessonSkills = { k: 'Kanji', v: 'Từ vựng', g: 'Ngữ pháp', r: 'Đọc hiểu', l: 'Nghe hiểu' };
const lessonIdFormat = /^([kvgrl])[1-9]\d{0,5}$/;
const maxQuestions = 50;
const mixedSkills = new Map([['kanji', 'Kanji'], ['vocabulary', 'Từ vựng'], ['grammar', 'Ngữ pháp']]);
const mockContract = JSON.parse(readFileSync(new URL('mock-n5/exam.json', contractsRoot), 'utf8'));
const mockQuestions = new Map(mockContract.questions.map(question => [question.id, question]));

const timestampFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const attemptIdFormat = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const audioAssetPath = /^\/audio\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:wav|mp3|ogg|m4a|webm)$/i;

export function isAttemptId(value) {
  return typeof value === 'string' && attemptIdFormat.test(value);
}

export function isProgressLessonId(value) {
  return typeof value === 'string' && lessonIdFormat.test(value);
}

function isTimestamp(value) {
  if (typeof value !== 'string' || !timestampFormat.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isOptionIndex(value, options) {
  return Number.isInteger(value) && value >= 0 && value < options.length;
}

function readQuestion(value, expected) {
  if (!isRecord(value)) return null;
  const { id, lessonId, level, skill, topic, prompt, options, answer, explanation } = value;
  if (id !== expected.id || lessonId !== expected.lessonId || level !== 'N5' || skill !== expected.skill
    || ![topic, prompt, explanation].every(isText) || !Array.isArray(options) || options.length < 2
    || !options.every(isText) || new Set(options).size !== options.length || !isOptionIndex(answer, options)) return null;
  return { id, ...(lessonId !== undefined ? { lessonId } : {}), level, skill, topic, prompt, options, answer, explanation };
}

function readListening(value) {
  if (!isRecord(value)) return null;
  const { audioPath, transcript } = value;
  if (typeof audioPath !== 'string' || !audioAssetPath.test(audioPath) || !Array.isArray(transcript) || !transcript.length
    || !transcript.every(line => isRecord(line) && isText(line.speaker) && isText(line.text))) return null;
  return { audioPath, transcript: transcript.map(({ speaker, text }) => ({ speaker, text })) };
}

function readGradedQuestions(value, expectedQuestions) {
  const { questionIds, correctCount, totalCount } = value;
  if (totalCount !== expectedQuestions.length || totalCount < 1
    || !Number.isInteger(correctCount) || correctCount < 0 || correctCount > totalCount
    || ![questionIds, value.questions, value.answers].every(items => Array.isArray(items) && items.length === totalCount)) return null;

  const questions = [];
  const answers = [];
  for (const [index, questionId] of questionIds.entries()) {
    // A repeated question would be counted twice.
    const expected = expectedQuestions[index];
    if (questionId !== expected.id || questionIds.indexOf(questionId) !== index) return null;

    const question = readQuestion(value.questions[index], expected);
    const answer = value.answers[index];
    if (!question || !isRecord(answer) || answer.questionId !== questionId
      || (answer.selectedOption !== null && !isOptionIndex(answer.selectedOption, question.options))) return null;
    questions.push(question);
    answers.push({ questionId, selectedOption: answer.selectedOption });
  }
  if (answers.filter(({ selectedOption }, index) => selectedOption === questions[index].answer).length !== correctCount) return null;

  return { questionIds, questions, answers, correctCount, totalCount };
}

function readLessonAttempt(value) {
  const { lessonId, lessonTitle, passage } = value;
  if (!isProgressLessonId(lessonId) || (lessonTitle !== undefined && !isText(lessonTitle))) return null;

  const skill = lessonSkills[lessonId[0]];
  const listening = readListening(value.listening);
  if (skill === 'Đọc hiểu' ? !isText(passage) : passage !== undefined) return null;
  if (skill === 'Nghe hiểu' ? !listening : value.listening !== undefined) return null;

  // The snapshot is the only record of the lesson here: it has to agree with itself.
  const { questionIds } = value;
  if (!Array.isArray(questionIds) || !questionIds.length || questionIds.length > maxQuestions
    || !questionIds.every(id => isText(id) && id.startsWith(`${lessonId}-`))) return null;
  const graded = readGradedQuestions(value, questionIds.map(id => ({ id, lessonId, skill })));
  return graded ? { lessonId, ...(lessonTitle !== undefined ? { lessonTitle } : {}),
    ...(passage !== undefined ? { passage } : {}), ...(listening ? { listening } : {}), ...graded } : null;
}

// Learning draws the questions at random, so the set only has to agree with itself and
// hold every skill.
function readMixedSet(value) {
  const { questionIds } = value;
  if (!Array.isArray(questionIds) || !questionIds.length || questionIds.length > maxQuestions) return null;
  const expected = questionIds.map(id => {
    const lessonId = typeof id === 'string' ? id.split('-', 1)[0] : undefined;
    return { id, lessonId: isProgressLessonId(lessonId) ? lessonId : null, skill: lessonSkills[lessonId?.[0]] };
  });
  if (![...mixedSkills.values()].every(skill => expected.some(question => question.skill === skill))
    || !expected.every(question => [...mixedSkills.values()].includes(question.skill))) return null;
  return readGradedQuestions(value, expected);
}

function readMixedAttempt(value, findOriginal) {
  const { lessonId, lessonTitle, passage, listening, exam, completionReason, missedRetryOf, retrySkill } = value;
  if ([lessonId, lessonTitle, passage, listening, exam, completionReason].some(field => field !== undefined)) return null;
  if (missedRetryOf === undefined && retrySkill === undefined) return readMixedSet(value);

  const skill = mixedSkills.get(retrySkill);
  if (missedRetryOf === undefined || !skill) return null;
  const original = findOriginal?.(missedRetryOf);
  if (original?.type !== 'mixed' || original.level !== 'N5'
    || original.missedRetryOf !== undefined || original.retrySkill !== undefined) return null;

  const expected = original.questions.filter((question, index) => question.skill === skill
    && original.answers[index].selectedOption !== question.answer);
  const graded = readGradedQuestions(value, expected);
  return graded && isDeepStrictEqual(graded.questions, expected) ? { retrySkill, ...graded } : null;
}

function readMockExam(value) {
  if (!isRecord(value)) return null;
  const { id, title, scope, durationSeconds, sections } = value;
  if (id !== mockContract.id || !isText(title) || !Array.isArray(sections)) return null;

  const expectedSections = scope === 'all' ? mockContract.sections
    : scope === 'section' ? mockContract.sections.filter(section => section.id === sections[0]?.id) : [];
  if (!expectedSections.length || sections.length !== expectedSections.length
    || durationSeconds !== expectedSections.reduce((seconds, section) => seconds + section.durationSeconds, 0)) return null;

  const savedSections = [];
  for (const [index, section] of sections.entries()) {
    const expected = expectedSections[index];
    if (!isRecord(section) || section.id !== expected.id || !isText(section.title) || !isText(section.description)
      || section.durationSeconds !== expected.durationSeconds
      || !isDeepStrictEqual(section.questionIds, expected.questionIds)) return null;
    savedSections.push({ id: section.id, title: section.title, description: section.description,
      durationSeconds: section.durationSeconds, questionIds: section.questionIds });
  }
  return { id, title, scope, durationSeconds, sections: savedSections };
}

function readMockAttempt(value) {
  const { lessonId, lessonTitle, passage, listening, missedRetryOf, retrySkill, completionReason } = value;
  if ([lessonId, lessonTitle, passage, listening, missedRetryOf, retrySkill].some(field => field !== undefined)
    || (completionReason !== 'manual' && completionReason !== 'timeout')) return null;

  const exam = readMockExam(value.exam);
  if (!exam) return null;
  const expected = exam.sections.flatMap(section => section.questionIds.map(id => mockQuestions.get(id)));
  const graded = readGradedQuestions(value, expected);
  return graded ? { exam, completionReason, ...graded } : null;
}

export function readAttempt(value, findOriginal) {
  if (!isRecord(value)) return null;
  const { id, type, level, startedAt, submittedAt, missedRetryOf } = value;
  if (!isAttemptId(id) || level !== 'N5'
    || !isTimestamp(startedAt) || !isTimestamp(submittedAt) || submittedAt < startedAt
    || (missedRetryOf !== undefined && (!isAttemptId(missedRetryOf) || missedRetryOf === id))) return null;

  const attempt = type === 'lesson' ? readLessonAttempt(value)
    : type === 'mixed' ? readMixedAttempt(value, findOriginal)
    : type === 'mock' ? readMockAttempt(value) : null;
  return attempt ? { id, type, level, startedAt, submittedAt,
    ...(missedRetryOf !== undefined ? { missedRetryOf } : {}), ...attempt } : null;
}
