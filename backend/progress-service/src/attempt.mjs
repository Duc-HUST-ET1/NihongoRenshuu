const questionOrder = ['k1-meaning', 'k1-reading', 'k1-sunday', 'k1-example'];
const timestampFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const attemptIdFormat = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function isAttemptId(value) {
  return typeof value === 'string' && attemptIdFormat.test(value);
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

function readQuestion(value, questionId) {
  if (!isRecord(value)) return null;
  const { id, lessonId, level, skill, topic, prompt, options, answer, explanation } = value;
  if (id !== questionId || lessonId !== 'k1' || level !== 'N5' || skill !== 'Kanji'
    || ![topic, prompt, explanation].every(isText) || !Array.isArray(options) || options.length < 2
    || !options.every(isText) || new Set(options).size !== options.length || !isOptionIndex(answer, options)) return null;
  return { id, lessonId, level, skill, topic, prompt, options, answer, explanation };
}

export function readAttempt(value) {
  if (!isRecord(value)) return null;
  const { id, type, lessonId, level, lessonTitle, startedAt, submittedAt, missedRetryOf, questionIds, correctCount, totalCount } = value;
  if (!isAttemptId(id) || type !== 'lesson' || lessonId !== 'k1' || level !== 'N5'
    || (lessonTitle !== undefined && !isText(lessonTitle))
    || !isTimestamp(startedAt) || !isTimestamp(submittedAt) || submittedAt < startedAt
    || (missedRetryOf !== undefined && (!isAttemptId(missedRetryOf) || missedRetryOf === id))
    || !Number.isInteger(totalCount) || totalCount < 1 || totalCount > questionOrder.length
    || (missedRetryOf === undefined && totalCount !== questionOrder.length)
    || !Number.isInteger(correctCount) || correctCount < 0 || correctCount > totalCount
    || ![questionIds, value.questions, value.answers].every(items => Array.isArray(items) && items.length === totalCount)) return null;

  const questions = [];
  const answers = [];
  let previousPosition = -1;
  for (const [index, questionId] of questionIds.entries()) {
    const position = questionOrder.indexOf(questionId);
    if (position <= previousPosition) return null;
    previousPosition = position;

    const question = readQuestion(value.questions[index], questionId);
    const answer = value.answers[index];
    if (!question || !isRecord(answer) || answer.questionId !== questionId
      || (answer.selectedOption !== null && !isOptionIndex(answer.selectedOption, question.options))) return null;
    questions.push(question);
    answers.push({ questionId, selectedOption: answer.selectedOption });
  }
  if (answers.filter(({ selectedOption }, index) => selectedOption === questions[index].answer).length !== correctCount) return null;

  return { id, type, lessonId, level, ...(lessonTitle !== undefined ? { lessonTitle } : {}), startedAt, submittedAt,
    ...(missedRetryOf !== undefined ? { missedRetryOf } : {}), questionIds, questions, answers, correctCount, totalCount };
}
