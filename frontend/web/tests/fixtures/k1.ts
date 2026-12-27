import type { Lesson, Question } from '../../src/data';

// Snapshot of the k1 contract and its questions in src/data.ts. This is not a DB seed or an API contract.
// Keep every string, ID and array position unchanged when comparing data.
export const k1Lesson: Lesson = {
  id: 'k1',
  title: '日 — Mặt trời, ngày',
  skill: 'Kanji',
  level: 'N5',
  topic: 'Thiên nhiên',
  japanese: '日',
  reading: 'にち・ひ',
  meaning: 'ngày, mặt trời',
  detail: 'Bộ 日 thường xuất hiện trong từ chỉ thời gian và mặt trời.',
  examples: [
    {
      jp: '日本語を勉強します。',
      reading: 'にほんごをべんきょうします。',
      vi: 'Tôi học tiếng Nhật.',
    },
    {
      jp: '日曜日に休みます。',
      reading: 'にちようびにやすみます。',
      vi: 'Tôi nghỉ vào Chủ nhật.',
    },
  ],
};

export const k1Questions: Question[] = [
  {
    id: 'k1-meaning',
    lessonId: 'k1',
    prompt: 'Chữ Kanji「日」có nghĩa nào sau đây?',
    options: ['Ngày, mặt trời', 'Nước', 'Ngọn núi', 'Ăn'],
    answer: 0,
    explanation: '日 mang nghĩa ngày hoặc mặt trời, thường gặp trong từ chỉ thời gian.',
    level: 'N5',
    skill: 'Kanji',
    topic: 'Thiên nhiên',
  },
  {
    id: 'k1-reading',
    lessonId: 'k1',
    prompt: 'Chọn cặp cách đọc của「日」đã học trong bài.',
    options: ['みず・すい', 'にち・ひ', 'しょく・た', 'しん・あたら'],
    answer: 1,
    explanation: 'Bài học giới thiệu hai cách đọc にち và ひ của 日.',
    level: 'N5',
    skill: 'Kanji',
    topic: 'Thiên nhiên',
  },
  {
    id: 'k1-sunday',
    lessonId: 'k1',
    prompt: '「日曜日に休みます。」có nghĩa là gì?',
    options: ['Tôi học tiếng Nhật.', 'Tôi ăn sáng.', 'Tôi nghỉ vào Chủ nhật.', 'Tôi uống nước.'],
    answer: 2,
    explanation: '日曜日（にちようび）là Chủ nhật; 休みます nghĩa là nghỉ.',
    level: 'N5',
    skill: 'Kanji',
    topic: 'Thiên nhiên',
  },
  {
    id: 'k1-example',
    lessonId: 'k1',
    prompt: 'Chọn câu có nghĩa “Tôi học tiếng Nhật.” trong ví dụ của bài.',
    options: ['日曜日に休みます。', '朝ご飯を食べます。', '水を一杯ください。', '日本語を勉強します。'],
    answer: 3,
    explanation: '日本語（にほんご）là tiếng Nhật; 勉強します là học.',
    level: 'N5',
    skill: 'Kanji',
    topic: 'Thiên nhiên',
  },
];

// In the question order above: correct, correct, incorrect, explicitly skipped.
// The existing frontend uses zero-based option indices, not option IDs.
export const k1Choices: (number | null)[] = [0, 1, 0, null];
