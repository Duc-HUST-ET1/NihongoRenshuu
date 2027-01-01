// Mixed practice covers the skills that need no passage or recording, in this order.
const mixedSkills = ['Kanji', 'Từ vựng', 'Ngữ pháp'];
const questionsPerSkill = 4;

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
    WHERE l.level = ? GROUP BY l.id ORDER BY substr(l.id, 1, 1), CAST(substr(l.id, 2) AS INTEGER), l.id`);
  const lessonById = db.prepare(`SELECT
    id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json, passage, words_json
    FROM lessons WHERE id = ?`);
  const questionsByLesson = db.prepare(`${questionFields}
    WHERE q.lesson_id = ? ORDER BY q.position ASC`);
  // One question from each lesson comes first, so a set repeats a lesson only when there are too few.
  const randomQuestions = db.prepare(`${questionFields}
    JOIN (SELECT id, ROW_NUMBER() OVER (PARTITION BY lesson_id ORDER BY random()) AS pick FROM questions) r ON r.id = q.id
    WHERE l.level = 'N5' AND l.skill = ? ORDER BY r.pick, random() LIMIT ?`);

  return {
    listLessons(level) {
      return lessonsByLevel.all(level);
    },
    getLesson(id) {
      const row = lessonById.get(id);
      if (!row) return null;
      const { examples_json, passage, words_json, ...lesson } = row;
      return { ...lesson, ...(words_json === null ? {} : { words: JSON.parse(words_json) }),
        examples: JSON.parse(examples_json), ...(passage === null ? {} : { passage }) };
    },
    getQuestions(lessonId) {
      return questionsByLesson.all(lessonId).map(questionFromRow);
    },
    // Null when a skill has too few questions for a full set.
    getN5MixedQuestions() {
      const sets = mixedSkills.map(skill => randomQuestions.all(skill, questionsPerSkill));
      return sets.every(rows => rows.length === questionsPerSkill) ? sets.flat().map(questionFromRow) : null;
    },
  };
}
