export function createLessonRepository(db) {
  const lessonById = db.prepare(`SELECT
    id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json
    FROM lessons WHERE id = ?`);
  const questionsByLesson = db.prepare(`SELECT
    q.id, q.lesson_id AS lessonId, q.prompt, q.options_json, q.answer, q.explanation,
    l.level, l.skill, l.topic
    FROM questions q JOIN lessons l ON l.id = q.lesson_id
    WHERE q.lesson_id = ? ORDER BY q.position ASC`);

  return {
    getLesson(id) {
      const row = lessonById.get(id);
      if (!row) return null;
      const { examples_json, ...lesson } = row;
      return { ...lesson, examples: JSON.parse(examples_json) };
    },
    getQuestions(lessonId) {
      return questionsByLesson.all(lessonId).map(({ options_json, ...question }) => ({
        ...question, options: JSON.parse(options_json),
      }));
    },
  };
}
