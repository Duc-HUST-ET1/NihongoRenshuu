import { readFileSync } from 'node:fs';

const contractsRoot = new URL('../../../shared/api-contracts/', import.meta.url);
const lessonContracts = new Map();
for (const name of ['learning-k1', 'learning-k2', 'learning-v1', 'learning-g1', 'learning-r1', 'listening-l1']) {
  const lesson = JSON.parse(readFileSync(new URL(`${name}/lesson.json`, contractsRoot), 'utf8'));
  const questions = JSON.parse(readFileSync(new URL(`${name}/questions.json`, contractsRoot), 'utf8'));
  lessonContracts.set(lesson.id, { id: lesson.id, skill: lesson.skill, questionOrder: questions.map(question => question.id) });
}

const timestampFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const attemptIdFormat = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const audioAssetPath = /^\/audio\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:wav|mp3|ogg|m4a|webm)$/i;

export function isAttemptId(value) {
  return typeof value === 'string' && attemptIdFormat.test(value);
}

export function isProgressLessonId(value) {
  return lessonContracts.has(value);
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

function readQuestion(value, questionId, lesson) {
  if (!isRecord(value)) return null;
  const { id, lessonId, level, skill, topic, prompt, options, answer, explanation } = value;
  if (id !== questionId || lessonId !== lesson.id || level !== 'N5' || skill !== lesson.skill
    || ![topic, prompt, explanation].every(isText) || !Array.isArray(options) || options.length < 2
    || !options.every(isText) || new Set(options).size !== options.length || !isOptionIndex(answer, options)) return null;
  return { id, lessonId, level, skill, topic, prompt, options, answer, explanation };
}

function readListening(value) {
  if (!isRecord(value)) return null;
  const { audioPath, transcript } = value;
  if (typeof audioPath !== 'string' || !audioAssetPath.test(audioPath) || !Array.isArray(transcript) || !transcript.length
    || !transcript.every(line => isRecord(line) && isText(line.speaker) && isText(line.text))) return null;
  return { audioPath, transcript: transcript.map(({ speaker, text }) => ({ speaker, text })) };
}

export function readAttempt(value) {
  if (!isRecord(value)) return null;
  const { id, type, lessonId, level, lessonTitle, passage, startedAt, submittedAt, missedRetryOf, questionIds, correctCount, totalCount } = value;
  const lesson = lessonContracts.get(lessonId);
  if (!isAttemptId(id) || type !== 'lesson' || !lesson || level !== 'N5'
    || (lessonTitle !== undefined && !isText(lessonTitle))
    || !isTimestamp(startedAt) || !isTimestamp(submittedAt) || submittedAt < startedAt
    || (missedRetryOf !== undefined && (!isAttemptId(missedRetryOf) || missedRetryOf === id))) return null;

  const { questionOrder } = lesson;
  if (!Number.isInteger(totalCount) || totalCount < 1 || totalCount > questionOrder.length
    || (missedRetryOf === undefined && totalCount !== questionOrder.length)
    || !Number.isInteger(correctCount) || correctCount < 0 || correctCount > totalCount
    || ![questionIds, value.questions, value.answers].every(items => Array.isArray(items) && items.length === totalCount)) return null;

  const listening = readListening(value.listening);
  if (lessonId === 'r1' ? !isText(passage) : passage !== undefined) return null;
  if (lessonId === 'l1' ? !listening : value.listening !== undefined) return null;

  const questions = [];
  const answers = [];
  let previousPosition = -1;
  for (const [index, questionId] of questionIds.entries()) {
    const position = questionOrder.indexOf(questionId);
    if (position <= previousPosition) return null;
    previousPosition = position;

    const question = readQuestion(value.questions[index], questionId, lesson);
    const answer = value.answers[index];
    if (!question || !isRecord(answer) || answer.questionId !== questionId
      || (answer.selectedOption !== null && !isOptionIndex(answer.selectedOption, question.options))) return null;
    questions.push(question);
    answers.push({ questionId, selectedOption: answer.selectedOption });
  }
  if (answers.filter(({ selectedOption }, index) => selectedOption === questions[index].answer).length !== correctCount) return null;

  return { id, type, lessonId, level, ...(lessonTitle !== undefined ? { lessonTitle } : {}),
    ...(passage !== undefined ? { passage } : {}), ...(listening ? { listening } : {}), startedAt, submittedAt,
    ...(missedRetryOf !== undefined ? { missedRetryOf } : {}), questionIds, questions, answers, correctCount, totalCount };
}
