import { createServer } from 'node:http';
import { createLessonRepository } from './lessons.mjs';

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  response.end(JSON.stringify(body));
}

export function createLearningServer(db) {
  const repository = createLessonRepository(db);
  // Reads a migrated table, so a missing or broken database is not reported as healthy.
  const checkDatabase = db.prepare('SELECT version FROM schema_migrations LIMIT 1');
  return createServer((request, response) => {
    try {
      const { pathname: path, searchParams } = new URL(request.url, 'http://localhost');
      if (path === '/health') {
        checkDatabase.get();
        sendJson(response, 200, { status: 'ok' });
        return;
      }
      const isList = path === '/api/lessons';
      const isN5Mixed = path === '/api/practice/n5-mixed';
      const route = /^\/api\/lessons\/([^/]+)(\/questions)?$/.exec(path);
      if (!isList && !isN5Mixed && !route) {
        sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn.' } });
        return;
      }
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Chỉ hỗ trợ GET.' } }, { Allow: 'GET' });
        return;
      }
      if (isN5Mixed) {
        const { questions, error } = repository.getN5MixedQuestions();
        if (error) {
          const message = error === 'missing'
            ? 'Bộ luyện tổng hợp N5 chưa có đủ sáu câu hỏi.'
            : 'Câu hỏi trong bộ luyện tổng hợp N5 không đúng cấp độ, bài học hoặc cơ cấu kỹ năng.';
          sendJson(response, 503, { error: { code: 'PRACTICE_UNAVAILABLE', message } });
          return;
        }
        sendJson(response, 200, questions);
        return;
      }
      if (isList) {
        const levels = searchParams.getAll('level');
        if (levels.length !== 1 || levels[0] !== 'N5') {
          sendJson(response, 400, { error: { code: 'INVALID_REQUEST', message: 'Danh sách bài học yêu cầu level=N5.' } });
          return;
        }
        sendJson(response, 200, repository.listLessons(levels[0]));
        return;
      }
      let lessonId;
      try { lessonId = decodeURIComponent(route[1]); }
      catch {
        sendJson(response, 400, { error: { code: 'INVALID_REQUEST', message: 'ID bài học không hợp lệ.' } });
        return;
      }
      const lesson = repository.getLesson(lessonId);
      if (!lesson) {
        sendJson(response, 404, { error: { code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học.', lessonId } });
        return;
      }
      sendJson(response, 200, route[2] ? repository.getQuestions(lessonId) : lesson);
    } catch (error) {
      console.error('Learning API request failed:', error);
      sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: 'Không thể đọc dữ liệu bài học.' } });
    }
  });
}
