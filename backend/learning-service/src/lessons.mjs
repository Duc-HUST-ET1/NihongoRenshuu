const n5MixedSelection = [
  { id: 'k1-meaning', lessonId: 'k1', skill: 'Kanji' },
  { id: 'k2-reading', lessonId: 'k2', skill: 'Kanji' },
  { id: 'v1-request', lessonId: 'v1', skill: 'Từ vựng' },
  { id: 'v1-complete', lessonId: 'v1', skill: 'Từ vựng' },
  { id: 'g1-form', lessonId: 'g1', skill: 'Ngữ pháp' },
  { id: 'g1-write', lessonId: 'g1', skill: 'Ngữ pháp' },
];

const questionFields = `SELECT
  q.id, q.lesson_id AS lessonId, q.prompt, q.options_json, q.answer, q.explanation,
  l.level, l.skill, l.topic
  FROM questions q JOIN lessons l ON l.id = q.lesson_id`;

function questionFromRow({ options_json, ...question }) {
  return { ...question, options: JSON.parse(options_json) };
}

export function createLessonRepository(db) {
  const lessonsByLevel = db.prepare(`SELECT
    l.id, l.title, l.level, l.skill, l.topic, l.japanese, l.reading, l.meaning,
    COUNT(q.id) AS questionCount
    FROM lessons l LEFT JOIN questions q ON q.lesson_id = l.id
    WHERE l.level = ? GROUP BY l.id ORDER BY l.id ASC`);
  const lessonById = db.prepare(`SELECT
    id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json, passage
    FROM lessons WHERE id = ?`);
  const questionsByLesson = db.prepare(`${questionFields}
    WHERE q.lesson_id = ? ORDER BY q.position ASC`);
  const mixedIds = n5MixedSelection.map(({ id }) => id);
  const mixedQuestions = db.prepare(`${questionFields}
    WHERE q.id IN (${mixedIds.map(() => '?').join(', ')})`);

  return {
    listLessons(level) {
      return lessonsByLevel.all(level);
    },
    getLesson(id) {
      const row = lessonById.get(id);
      if (!row) return null;
      const { examples_json, passage, ...lesson } = row;
      return { ...lesson, examples: JSON.parse(examples_json), ...(passage === null ? {} : { passage }) };
    },
    getQuestions(lessonId) {
      return questionsByLesson.all(lessonId).map(questionFromRow);
    },
    getN5MixedQuestions() {
      const rows = mixedQuestions.all(...mixedIds);
      if (rows.length !== mixedIds.length) return { error: 'missing' };

      const byId = new Map(rows.map(row => [row.id, row]));
      const ordered = mixedIds.map(id => byId.get(id));
      const matchesScope = ordered.every((row, index) => {
        const { lessonId, skill } = n5MixedSelection[index];
        return row?.level === 'N5' && row.lessonId === lessonId && row.skill === skill;
      });
      if (!matchesScope) return { error: 'scope' };
      return { questions: ordered.map(questionFromRow) };
    },
  };
}
