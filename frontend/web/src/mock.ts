import { questions, type Question } from './data.ts';
import { createQuizAttempt, quizReview, type ExamSection, type QuizResult } from './quiz.ts';

const library = '図書館は月曜日から金曜日まで、午前９時から午後５時まで開いています。土曜日と日曜日は休みです。';
const message = '田中さんへ。あした、午前１０時に駅で会いましょう。いっしょに公園へ行きます。お弁当を持ってきてください。山田';
const conversation = '店員：いらっしゃいませ。\n客：コーヒーを一つと水を二つお願いします。\n店員：はい。コーヒーは３００円です。水は無料です。\n客：ありがとうございます。';

// Separate from the quick-quiz bank: passages and question order belong to this sample exam.
export const mockQuestions: Question[] = [
  ...['k1-meaning', 'v1-meaning', 'g1-write', 'k1-example'].map(id => questions.find(question => question.id === id)!),
  { id: 'mock-n5-library-days', level: 'N5', skill: 'Đọc hiểu', topic: 'Thông báo',
    prompt: `Đọc thông báo sau:\n${library}\n\n図書館はいつ休みですか。`,
    options: ['土曜日と日曜日', '月曜日と火曜日', '毎日', '金曜日'], answer: 0,
    explanation: 'Thông báo ghi 土曜日と日曜日は休みです: thư viện nghỉ thứ Bảy và Chủ nhật.' },
  { id: 'mock-n5-library-hours', level: 'N5', skill: 'Đọc hiểu', topic: 'Thông báo',
    prompt: `Đọc thông báo sau:\n${library}\n\n月曜日、図書館は何時まで開いていますか。`,
    options: ['午前９時', '午後３時', '午後５時', '午後９時'], answer: 2,
    explanation: 'Thư viện mở từ 9 giờ sáng đến 5 giờ chiều (午後５時) vào các ngày từ thứ Hai đến thứ Sáu.' },
  { id: 'mock-n5-meeting-place', level: 'N5', skill: 'Đọc hiểu', topic: 'Tin nhắn',
    prompt: `Đọc tin nhắn sau:\n${message}\n\n二人はどこで会いますか。`,
    options: ['公園', '駅', '図書館', '学校'], answer: 1,
    explanation: '駅で会いましょう nghĩa là hãy gặp nhau ở nhà ga. Công viên là nơi họ sẽ cùng đi sau đó.' },
  { id: 'mock-n5-conversation-order', level: 'N5', skill: 'Nghe hiểu', topic: 'Hội thoại mẫu',
    prompt: `Đọc hội thoại mẫu (transcript, chưa có âm thanh):\n${conversation}\n\n客は水をいくつ注文しましたか。`,
    options: ['一つ', '三つ', '二つ', '四つ'], answer: 2,
    explanation: 'Khách gọi 水を二つ: hai cốc nước. 一つ là số lượng cà phê.' },
  { id: 'mock-n5-conversation-price', level: 'N5', skill: 'Nghe hiểu', topic: 'Hội thoại mẫu',
    prompt: `Đọc hội thoại mẫu (transcript, chưa có âm thanh):\n${conversation}\n\n客はいくら払いますか。`,
    options: ['１００円', '６００円', '９００円', '３００円'], answer: 3,
    explanation: 'Một cà phê giá 300 yên, còn nước miễn phí (無料). Tổng tiền là 300 yên.' },
];

export const mockExam: { id: string; title: string; level: string; sections: ExamSection[] } = {
  id: 'n5-sample-v1', title: 'Đề luyện N5 mẫu', level: 'N5',
  sections: [
    { id: 'language', title: 'Kiến thức ngôn ngữ', description: 'Kanji · Từ vựng · Ngữ pháp', durationSeconds: 6 * 60,
      questionIds: ['k1-meaning', 'v1-meaning', 'g1-write', 'k1-example'] },
    { id: 'reading', title: 'Đọc hiểu', description: 'Đọc thông báo và tin nhắn ngắn', durationSeconds: 6 * 60,
      questionIds: ['mock-n5-library-days', 'mock-n5-library-hours', 'mock-n5-meeting-place'] },
    { id: 'conversation', title: 'Hội thoại mẫu', description: 'Đọc transcript · Chưa có âm thanh', durationSeconds: 3 * 60,
      questionIds: ['mock-n5-conversation-order', 'mock-n5-conversation-price'] },
  ],
};

export function createMockAttempt(scope: string, level = 'N5') {
  if (level !== mockExam.level) return null;
  const sections = scope === 'all' ? mockExam.sections : mockExam.sections.filter(section => section.id === scope);
  const ids = sections.flatMap(section => section.questionIds);
  const bank = new Map(mockQuestions.map(question => [question.id, question]));
  if (!sections.length || !ids.length || new Set(ids).size !== ids.length
    || ids.some(id => bank.get(id)?.level !== level)) return null;
  return createQuizAttempt(ids.map(id => bank.get(id)!), {
    type: 'mock', level,
    exam: { id: mockExam.id, title: mockExam.title, scope: scope === 'all' ? 'all' : 'section',
      durationSeconds: sections.reduce((sum, section) => sum + section.durationSeconds, 0), sections },
  });
}

export function hasN5MockSnapshot(result: QuizResult) {
  const { exam, questions: snapshot, questionIds, answers, completionReason } = result;
  if (!exam || exam.id !== mockExam.id || typeof exam.title !== 'string' || !exam.title.trim()
    || (exam.scope !== 'all' && exam.scope !== 'section') || !Array.isArray(exam.sections)
    || (completionReason !== 'manual' && completionReason !== 'timeout')
    || [result.lessonTitle, result.passage, result.listening, result.missedRetryOf, result.retrySkill]
      .some(value => value !== undefined)) return false;

  const sections = exam.scope === 'all' ? mockExam.sections
    : mockExam.sections.filter(section => section.id === exam.sections[0]?.id);
  if (!sections.length || exam.sections.length !== sections.length
    || exam.durationSeconds !== sections.reduce((total, section) => total + section.durationSeconds, 0)
    || !sections.every((expected, index) => {
      const section = exam.sections[index];
      return section?.id === expected.id && typeof section.title === 'string' && section.title.trim()
        && typeof section.description === 'string' && section.description.trim()
        && section.durationSeconds === expected.durationSeconds && Array.isArray(section.questionIds)
        && section.questionIds.length === expected.questionIds.length
        && expected.questionIds.every((id, position) => section.questionIds[position] === id);
    })) return false;

  const ids = sections.flatMap(section => section.questionIds);
  return questionIds.length === ids.length && ids.every((id, position) => {
    const question = snapshot?.[position];
    const expected = mockQuestions.find(item => item.id === id);
    return questionIds[position] === id && answers[position]?.questionId === id && question?.id === id
      && question.level === 'N5' && question.skill === expected?.skill && question.lessonId === expected?.lessonId;
  });
}

export function mockSectionScores(result: QuizResult) {
  const review = quizReview(result, mockQuestions);
  const sections = result.exam?.sections;
  if (result.type !== 'mock' || !review || !sections?.length) return null;
  const ids = sections.flatMap(section => section.questionIds);
  if (ids.length !== review.length || new Set(ids).size !== ids.length
    || ids.some(id => !result.questionIds.includes(id))) return null;
  return sections.map(section => {
    const items = review.filter(item => section.questionIds.includes(item.question.id));
    return { id: section.id, title: section.title, correctCount: items.filter(item => item.status === 'correct').length,
      totalCount: items.length, skippedCount: items.filter(item => item.status === 'skipped').length,
      wrongCount: items.filter(item => item.status === 'incorrect').length };
  });
}
