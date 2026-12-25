import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockAttempt, mockSectionScores } from '../src/mock.ts';
import { gradeQuiz } from '../src/quiz.ts';
import { QUIZ_PREFS_KEY, persistQuizResult } from '../src/quizStorage.ts';
import {
  MOCK_DRAFT_KEY, createMockDraft, parseMockDraft, readMockDraft,
  writeMockDraft, clearMockDraft, remainingMockSeconds, finalizeMockDraft, gradeFinalizedMockDraft,
} from '../src/mockDraft.ts';

function fixture(scope = 'all') {
  const attempt = createMockAttempt(scope);
  const now = Date.parse(attempt.startedAt) + 2000;
  return { attempt, now, draft: createMockDraft(attempt, null, now) };
}

function storage(initial = null) {
  const values = new Map(initial === null ? [] : [[MOCK_DRAFT_KEY, initial]]);
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

test('draft freezes the attempt and creates only clean per-question state', () => {
  const { attempt, now, draft } = fixture();
  assert.equal(draft.version, 1);
  assert.equal(draft.attempt.id, attempt.id);
  assert.equal(draft.deadline, now + attempt.exam.durationSeconds * 1000);
  assert.equal(draft.index, 0);
  assert.equal(draft.retryId, null);
  assert.deepEqual(draft.flagged, []);
  assert.deepEqual(draft.answers, attempt.questions.map(() => null));
  assert.deepEqual(draft.attempt, attempt);
  attempt.questions[0].options[0] = 'Changed in current bank';
  attempt.exam.sections[0].questionIds.reverse();
  assert.notDeepEqual(draft.attempt.questions, attempt.questions);
  assert.notDeepEqual(draft.attempt.exam, attempt.exam);
});

test('reload keeps identity, answers in multiple sections, flags, position and absolute deadline', () => {
  const { draft, now } = fixture();
  const secondSectionIndex = draft.attempt.questions.findIndex(question =>
    draft.attempt.exam.sections[1].questionIds.includes(question.id));
  draft.retryId = 'prior-result-id';
  draft.answers[0] = draft.attempt.questions[0].answer;
  draft.answers[secondSectionIndex] = draft.attempt.questions[secondSectionIndex].answer;
  draft.flagged = [0, secondSectionIndex];
  draft.index = secondSectionIndex;
  const saved = storage();
  writeMockDraft(saved, draft);
  const restored = readMockDraft(saved);
  assert.equal(restored.status, 'ready');
  assert.deepEqual(restored.draft, draft);
  const duration = draft.attempt.exam.durationSeconds;
  assert.equal(remainingMockSeconds(restored.draft.deadline, now), duration);
  assert.equal(remainingMockSeconds(restored.draft.deadline, now + 59001), duration - 59);
  assert.equal(remainingMockSeconds(restored.draft.deadline, draft.deadline - 1), 1);
  assert.equal(remainingMockSeconds(restored.draft.deadline, draft.deadline), 0);
  assert.equal(remainingMockSeconds(restored.draft.deadline, draft.deadline + 20000), 0);
  const result = gradeQuiz(restored.draft.attempt, restored.draft.answers);
  assert.equal(result.id, draft.attempt.id);
  assert.equal(result.correctCount, 2);
  assert.equal(result.totalCount, draft.attempt.questions.length);
});

test('a valid frozen snapshot restores independently of current bank IDs and order', () => {
  const { draft } = fixture();
  draft.attempt.id = 'frozen-attempt';
  draft.attempt.exam.id = 'retired-sample-id';
  const firstId = draft.attempt.questions[0].id;
  draft.attempt.questions[0].id = 'retired-question-id';
  draft.attempt.exam.sections[0].questionIds = draft.attempt.exam.sections[0].questionIds
    .map(id => id === firstId ? 'retired-question-id' : id);
  draft.attempt.questions.reverse();
  const restored = parseMockDraft(JSON.stringify(draft));
  assert.equal(restored.status, 'ready');
  assert.deepEqual(restored.draft.attempt.questions, draft.attempt.questions);
  assert.deepEqual(restored.draft.attempt.exam, draft.attempt.exam);
});

test('single-section scope and retry identity survive reload without changing the original result', () => {
  const { attempt, now } = fixture('reading');
  const oldResult = gradeQuiz(attempt, [attempt.questions[0].answer]);
  const original = structuredClone(oldResult);
  const retry = createMockAttempt('reading');
  const draft = createMockDraft(retry, oldResult.id, Math.max(now, Date.parse(retry.startedAt)));
  const restored = parseMockDraft(JSON.stringify(draft));
  assert.equal(restored.status, 'ready');
  assert.notEqual(restored.draft.attempt.id, oldResult.id);
  assert.equal(restored.draft.retryId, oldResult.id);
  assert.equal(restored.draft.attempt.exam.scope, 'section');
  assert.equal(restored.draft.attempt.exam.sections.length, 1);
  assert.deepEqual(restored.draft.answers, retry.questions.map(() => null));
  assert.deepEqual(oldResult, original);
});

test('a finalized manual submission keeps its owner, timestamp and exact payload after the deadline and a reload', () => {
  const { attempt, now } = fixture();
  const draft = createMockDraft(attempt, null, now, 'account-a');
  draft.answers[0] = attempt.questions[0].answer;
  const at = draft.deadline - 1;
  const frozen = finalizeMockDraft(draft, at);
  const original = gradeFinalizedMockDraft(frozen);
  assert.equal(original.completionReason, 'manual');
  assert.equal(original.submittedAt, new Date(at).toISOString());
  assert.equal(original.id, attempt.id);
  assert.equal(original.answers[0].selectedOption, attempt.questions[0].answer);

  const saved = storage();
  writeMockDraft(saved, frozen);
  const restored = readMockDraft(saved);
  assert.equal(restored.status, 'ready');
  assert.equal(restored.draft.accountId, 'account-a');
  assert.equal(finalizeMockDraft(restored.draft, draft.deadline + 1000), restored.draft);
  assert.deepEqual(gradeFinalizedMockDraft(restored.draft), original);
});

test('a section that reaches the deadline records timeout and preserves skipped choices', () => {
  const { draft } = fixture('reading');
  draft.answers[0] = draft.attempt.questions[0].answer;
  const frozen = finalizeMockDraft(draft, draft.deadline);
  const result = gradeFinalizedMockDraft(frozen);
  assert.equal(frozen.accountId, undefined);
  assert.equal(result.completionReason, 'timeout');
  assert.equal(result.exam.scope, 'section');
  assert.deepEqual(result.exam.sections.map(section => section.id), ['reading']);
  assert.deepEqual(result.answers.map(answer => answer.selectedOption), [0, null, null]);
  assert.deepEqual(mockSectionScores(result).map(section => [section.correctCount, section.skippedCount]), [[1, 2]]);
});

test('missing drafts are empty while malformed JSON and incompatible snapshots are rejected', () => {
  assert.deepEqual(parseMockDraft(null), { status: 'empty' });
  for (const raw of ['', '{', 'null', '[]', 'true', '1', '"draft"', '{}']) {
    assert.deepEqual(parseMockDraft(raw), { status: 'invalid' }, raw);
  }
  const { draft } = fixture();
  const corruptions = [
    value => { value.version = 2; },
    value => { delete value.attempt; },
    value => { value.attempt.type = 'custom'; },
    value => { value.attempt.id = ' '; },
    value => { value.attempt.level = 'N4'; },
    value => { value.attempt.startedAt = 'not a timestamp'; },
    value => { value.attempt.questions = []; },
    value => { value.attempt.questions[1].id = value.attempt.questions[0].id; },
    value => { value.attempt.questions[0].level = 'N4'; },
    value => { value.attempt.questions[0].prompt = ''; },
    value => { value.attempt.questions[0].explanation = 1; },
    value => { value.attempt.questions[0].topic = null; },
    value => { value.attempt.questions[0].skill = []; },
    value => { value.attempt.questions[0].options = ['only one']; },
    value => { value.attempt.questions[0].options[0] = null; },
    value => { value.attempt.questions[0].options[0] = value.attempt.questions[0].options[1]; },
    value => { value.attempt.questions[0].answer = value.attempt.questions[0].options.length; },
    value => { value.attempt.questions[0].answer = 0.5; },
    value => { delete value.attempt.exam; },
    value => { value.attempt.exam.id = ''; },
    value => { value.attempt.exam.scope = 'unknown'; },
    value => { value.attempt.exam.scope = 'section'; },
    value => { value.attempt.exam.durationSeconds = 0; },
    value => { value.attempt.exam.sections = []; },
    value => { value.attempt.exam.sections[0].description = ''; },
    value => { value.attempt.exam.sections[0].durationSeconds = -1; },
    value => { value.attempt.exam.sections[1].id = value.attempt.exam.sections[0].id; },
    value => { value.attempt.exam.sections[0].questionIds = []; },
    value => { value.attempt.exam.sections[0].questionIds[0] = 'not-in-snapshot'; },
    value => { value.attempt.exam.sections[1].questionIds[0] = value.attempt.exam.sections[0].questionIds[0]; },
    value => { value.attempt.exam.sections[0].questionIds.pop(); },
    value => { value.retryId = ''; },
    value => { delete value.retryId; },
    value => { value.accountId = ''; },
    value => { value.completion = { reason: 'quit', submittedAt: value.attempt.startedAt }; },
    value => { value.completion = { reason: 'manual', submittedAt: 'invalid' }; },
    value => { value.answers.pop(); },
    value => { value.answers[0] = -1; },
    value => { value.answers[0] = value.attempt.questions[0].options.length; },
    value => { value.answers[0] = 1.5; },
    value => { value.flagged = [0, 0]; },
    value => { value.flagged = [value.attempt.questions.length]; },
    value => { value.flagged = [-1]; },
    value => { value.index = value.attempt.questions.length; },
    value => { value.index = -1; },
    value => { value.deadline = 0; },
    value => { value.deadline = Number.MAX_SAFE_INTEGER + 1; },
    value => { value.deadline = Date.parse(value.attempt.startedAt) - 1; },
    value => { value.deadline += 0.5; },
  ];
  for (const corrupt of corruptions) {
    const value = structuredClone(draft);
    corrupt(value);
    assert.deepEqual(parseMockDraft(JSON.stringify(value)), { status: 'invalid' }, String(corrupt));
  }
});

test('storage read failure is safe and write failure remains visible to the caller', () => {
  const blocked = () => { throw new Error('Storage blocked'); };
  assert.deepEqual(readMockDraft({ getItem: blocked }), { status: 'invalid' });
  const { draft } = fixture();
  assert.throws(() => writeMockDraft({ setItem: blocked }, draft), /Storage blocked/);
  assert.doesNotThrow(() => clearMockDraft({ getItem: blocked, removeItem: blocked }, draft.attempt.id));
});

test('completion clears only the matching draft while explicit discard can clear invalid data', () => {
  const { draft } = fixture();
  const saved = storage();
  writeMockDraft(saved, draft);
  clearMockDraft(saved, 'a-different-attempt');
  assert.equal(readMockDraft(saved).status, 'ready');
  clearMockDraft(saved, draft.attempt.id);
  assert.equal(readMockDraft(saved).status, 'empty');
  saved.setItem(MOCK_DRAFT_KEY, '{corrupt');
  clearMockDraft(saved, draft.attempt.id);
  assert.equal(readMockDraft(saved).status, 'invalid');
  clearMockDraft(saved);
  assert.equal(readMockDraft(saved).status, 'empty');
});

test('creating a draft rejects unsupported attempts and invalid timing', () => {
  const { attempt, now } = fixture();
  assert.throws(() => createMockDraft({ ...attempt, type: 'lesson' }, null, now), /Invalid mock attempt/);
  assert.throws(() => createMockDraft({ ...attempt, exam: undefined }, null, now), /Invalid mock attempt/);
  assert.throws(() => createMockDraft(attempt, '', now), /Invalid mock draft/);
  assert.throws(() => createMockDraft(attempt, null, NaN), /Invalid mock draft/);
  assert.throws(() => createMockDraft(attempt, null, Number.MAX_SAFE_INTEGER), /Invalid mock draft/);
});

test('restored expired retry saves one result with unchanged section scores and legacy history', () => {
  const previousAttempt = createMockAttempt('all');
  const previous = gradeQuiz(previousAttempt, [previousAttempt.questions[0].answer]);
  const previousSnapshot = structuredClone(previous);
  const { attempt, now } = fixture();
  const draft = createMockDraft(attempt, previous.id, now);
  draft.answers = draft.attempt.questions.map((question, index) => index % 3 === 0 ? question.answer
    : index % 3 === 1 ? (question.answer + 1) % question.options.length : null);
  draft.index = 5;
  draft.flagged = [2, 5];
  const saved = storage();
  saved.setItem(QUIZ_PREFS_KEY, JSON.stringify({ quizResults: [previous], history: [1, 4, 0], level: 'N5' }));
  writeMockDraft(saved, draft);
  const restored = readMockDraft(saved);
  assert.equal(restored.status, 'ready');
  assert.equal(restored.draft.retryId, previous.id);
  assert.notEqual(restored.draft.attempt.id, previous.id);
  assert.equal(remainingMockSeconds(restored.draft.deadline, draft.deadline - 1), 1);
  assert.equal(remainingMockSeconds(restored.draft.deadline, draft.deadline + 1), 0);

  const timeoutResult = { ...gradeQuiz(restored.draft.attempt, restored.draft.answers), completionReason: 'timeout' };
  const firstSnapshot = structuredClone(timeoutResult);
  const fallback = { quizResults: [], history: [] };
  const first = persistQuizResult(saved, fallback, timeoutResult);
  assert.deepEqual(first.result, firstSnapshot);
  assert.equal(readMockDraft(saved).status, 'ready');
  const persistedRaw = saved.getItem(QUIZ_PREFS_KEY);

  // A delayed manual callback must acknowledge the first saved ID, including its
  // original score and completion metadata, even if its candidate data differs.
  const duplicate = {
    ...gradeQuiz(restored.draft.attempt, restored.draft.attempt.questions.map(question => question.answer)),
    submittedAt: '2099-01-01T00:00:00.000Z',
    completionReason: 'manual',
  };
  const second = persistQuizResult(saved, fallback, duplicate);
  assert.deepEqual(second.result, firstSnapshot);
  assert.equal(saved.getItem(QUIZ_PREFS_KEY), persistedRaw);
  assert.equal(second.prefs.quizResults.filter(result => result.id === draft.attempt.id).length, 1);
  assert.deepEqual(second.prefs.quizResults[0], previousSnapshot);
  assert.deepEqual(second.prefs.history, [1, 4, 0]);
  const scores = mockSectionScores(second.result);
  assert.equal(scores.length, draft.attempt.exam.sections.length);
  assert.equal(scores.reduce((sum, section) => sum + section.correctCount, 0), second.result.correctCount);
  assert.equal(scores.reduce((sum, section) => sum + section.totalCount, 0), second.result.totalCount);
  assert.equal(scores.reduce((sum, section) => sum + section.skippedCount, 0), 3);
  assert.equal(scores.reduce((sum, section) => sum + section.wrongCount, 0), 3);

  clearMockDraft(saved, previous.id);
  assert.equal(readMockDraft(saved).status, 'ready');
  clearMockDraft(saved, second.result.id);
  assert.equal(readMockDraft(saved).status, 'empty');
  assert.equal(saved.getItem(QUIZ_PREFS_KEY), persistedRaw);
});
