export function createLessonRepository(db) {
  const lessonsByLevel = db.prepare(`SELECT
    l.id, l.title, l.level, l.skill, l.topic, l.japanese, l.reading, l.meaning,
    COUNT(q.id) AS questionCount
    FROM lessons l LEFT JOIN questions q ON q.lesson_id = l.id
    WHERE l.level = ? GROUP BY l.id ORDER BY l.id ASC`);
  const lessonById = db.prepare(`SELECT
    id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json, listening_json
    FROM lessons WHERE id = ?`);
  const questionsByLesson = db.prepare(`SELECT
    q.id, q.lesson_id AS lessonId, q.prompt, q.options_json, q.answer, q.explanation,
    l.level, l.skill, l.topic
    FROM questions q JOIN lessons l ON l.id = q.lesson_id
    WHERE q.lesson_id = ? ORDER BY q.position ASC`);

  return {
    listLessons(level) {
      return lessonsByLevel.all(level);
    },
    getLesson(id) {
      const row = lessonById.get(id);
      if (!row) return null;
      const { examples_json, listening_json, ...lesson } = row;
      return { ...lesson, examples: JSON.parse(examples_json), listening: JSON.parse(listening_json) };
    },
    getQuestions(lessonId) {
      return questionsByLesson.all(lessonId).map(({ options_json, ...question }) => ({
        ...question, options: JSON.parse(options_json),
      }));
    },
  };
}
