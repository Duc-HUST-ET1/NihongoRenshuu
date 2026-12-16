const timeoutMs = 15_000;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkLesson(lesson) {
  if (!isObject(lesson)) throw new Error('Phản hồi bài học phải là một đối tượng JSON.');
  for (const [field, expected] of Object.entries({ id: 'k1', japanese: '日', level: 'N5' })) {
    if (lesson[field] !== expected) {
      const actual = JSON.stringify(lesson[field]) ?? '(thiếu trường)';
      throw new Error(`Trường ${field} cần là ${JSON.stringify(expected)}, nhận ${actual}.`);
    }
  }
  return 'Đúng bài k1 (日, N5).';
}

function checkQuestions(questions) {
  if (!Array.isArray(questions)) throw new Error('Phản hồi câu hỏi phải là một mảng JSON.');
  if (questions.length !== 4) throw new Error(`Cần đúng 4 câu hỏi, nhận ${questions.length}.`);
  const invalidIndex = questions.findIndex(question => !isObject(question));
  if (invalidIndex !== -1) throw new Error(`Câu hỏi số ${invalidIndex + 1} phải là một đối tượng JSON.`);
  return 'Có đúng 4 câu hỏi.';
}

async function checkEndpoint(url, validate) {
  const signal = AbortSignal.timeout(timeoutMs);
  let status = 'không nhận được';
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'manual',
      signal,
    });
    status = response.status;
    const contentType = response.headers.get('content-type');
    if (status !== 200 || contentType?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      await response.body?.cancel().catch(() => {});
      if (status !== 200) throw new Error('Cần HTTP 200 từ URL này.');
      throw new Error(`Cần Content-Type application/json, nhận ${contentType ?? '(thiếu header)'}.`);
    }
    const result = validate(await response.json());
    console.log(`ĐẠT | GET ${url.href} | HTTP ${status} | ${result}`);
    return true;
  } catch (error) {
    let reason = error.cause?.message ?? error.message;
    if (error instanceof SyntaxError) reason = 'Nội dung phản hồi không phải JSON hợp lệ.';
    if (signal.aborted) reason = `Quá ${timeoutMs / 1000} giây chờ phản hồi.`;
    console.error(`LỖI | GET ${url.href} | HTTP ${status} | ${reason}`);
    return false;
  }
}

async function main(args) {
  const base = args.length === 1 ? URL.parse(args[0]) : null;
  if (!base || !['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
    console.error('LỖI | Cần đúng một URL HTTP(S) của web thử nghiệm, không chứa thông tin đăng nhập.');
    console.error('Chạy node scripts/smoke-k1.mjs https://staging.example.com');
    return 1;
  }

  console.log(`Môi trường thử nghiệm | ${base.origin}`);
  const lessonOk = await checkEndpoint(new URL('/api/lessons/k1', base), checkLesson);
  const questionsOk = await checkEndpoint(new URL('/api/lessons/k1/questions', base), checkQuestions);
  console.log('CẦN THỬ TAY | Phiên bản | Đối chiếu SHA hoặc mã bản dựng đang chạy tại môi trường trên với bản dự kiến trong hệ thống triển khai.');
  console.log('CẦN THỬ TAY | Trình duyệt | Kiểm tra bài 日, lượt luyện bốn câu và kết quả 2/4 (50%).');
  return lessonOk && questionsOk ? 0 : 1;
}

process.exitCode = await main(process.argv.slice(2));
