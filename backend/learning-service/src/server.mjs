import { createServer } from 'node:http';
import { createLessonRepository } from './lessons.mjs';

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  response.end(JSON.stringify(body));
}

export function createLearningServer(db) {
  const repository = createLessonRepository(db);
  return createServer((request, response) => {
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      const route = /^\/api\/lessons\/([^/]+)(\/questions)?$/.exec(path);
      if (!route) {
        sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn.' } });
        return;
      }
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Chỉ hỗ trợ GET.' } }, { Allow: 'GET' });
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
