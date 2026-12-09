import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Clock3, Flag, GraduationCap, X } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { QuizQuestionMap } from './QuizQuestionMap';
import { createQuizAttempt, gradeQuiz, quizReview, type QuizAttempt, type QuizResult } from './quiz';
import { createMockAttempt, mockExam, mockQuestions, mockSectionScores } from './mock';
import { clearMockDraft, createMockDraft, readMockDraft, remainingMockSeconds, writeMockDraft, type MockDraft, type MockDraftRead } from './mockDraft';

export function MockExamPage({ results, targetLevel, onComplete }: {
  results: QuizResult[]; targetLevel: string; onComplete: (result: QuizResult) => QuizResult;
}) {
  const [params] = useSearchParams();
  const retryId = params.get('retry');
  const retry = results.find(result => result.id === retryId);
  const validRetry = retry && mockSectionScores(retry) ? retry : undefined;
  const navigate = useNavigate();
  const [level, setLevel] = useState(targetLevel === 'N4' ? 'N4' : 'N5');
  const [scope, setScope] = useState('all');
  const [restored] = useState<MockDraftRead>(() => {
    try { return readMockDraft(sessionStorage); }
    catch { return { status: 'invalid' }; }
  });
  const [draft, setDraft] = useState<MockDraft | null>(() => restored.status === 'ready' ? restored.draft : null);
  const currentDraft = useRef(draft);
  const [invalidDraft, setInvalidDraft] = useState(restored.status === 'invalid');
  const [storageError, setStorageError] = useState('');
  const [saveError, setSaveError] = useState('');
  const failedSave = useRef(false);
  const [confirm, setConfirm] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [discardConfirm, setDiscardConfirm] = useState(false);
  const [seconds, setSeconds] = useState(() => draft ? remainingMockSeconds(draft.deadline) : 0);
  const submitted = useRef(false);
  const startedRetry = useRef<string | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusQuestion = useRef(false);
  const attempt = draft?.attempt;
  const index = draft?.index ?? 0;
  const answers = draft?.answers ?? [];
  const flagged = draft?.flagged ?? [];
  const deadline = draft?.deadline ?? 0;

  // Save each interaction synchronously: a reload immediately after a click must
  // recover it, without waiting for an effect or changing the frozen deadline.
  const storeDraft = (next: MockDraft) => {
    try { writeMockDraft(sessionStorage, next); }
    catch {
      setStorageError('Không lưu được bản nháp trong tab này. Thao tác vừa rồi chưa được lưu; hãy thử lại.');
      return false;
    }
    currentDraft.current = next;
    setDraft(next);
    setStorageError('');
    return true;
  };
  const begin = (next: QuizAttempt, source: string | null = null) => {
    if (currentDraft.current) return;
    let nextDraft: MockDraft;
    try { nextDraft = createMockDraft(next, source); }
    catch {
      setStorageError('Đề đã lưu không còn tương thích. Hãy quay về chọn đề mẫu N5 hiện có.');
      return;
    }
    if (!storeDraft(nextDraft)) return;
    submitted.current = false;
    failedSave.current = false;
    setSaveError('');
    setConfirm(false);
    setListOpen(false);
    setSeconds(remainingMockSeconds(nextDraft.deadline));
  };
  const start = () => {
    const next = createMockAttempt(scope, level);
    if (next) begin(next);
  };
  const startRetry = () => {
    if (!validRetry) return;
    const review = quizReview(validRetry, mockQuestions);
    if (review) begin(createQuizAttempt(review.map(item => item.question), {
      type: 'mock', level: validRetry.level, exam: validRetry.exam,
    }), validRetry.id);
  };

  const finish = (reason: 'manual' | 'timeout', retrySave = false) => {
    const pending = currentDraft.current;
    if (!pending || submitted.current || (failedSave.current && !retrySave)) return;
    // Both the clock and manual submission acquire this guard before saving.
    submitted.current = true;
    returnFocus.current = null;
    setConfirm(false);
    setListOpen(false);
    setDiscardConfirm(false);
    let saved: QuizResult;
    try {
      const existing = results.find(result => result.id === pending.attempt.id);
      saved = onComplete(existing ?? { ...gradeQuiz(pending.attempt, pending.answers), completionReason: reason });
    } catch {
      submitted.current = false;
      failedSave.current = true;
      setSaveError('Chưa lưu được kết quả. Bản nháp vẫn được giữ trong tab này. Hãy thử lưu lại trước khi rời trang.');
      return;
    }
    // Move the URL first. Reloading at any later point opens the saved result;
    // a leftover draft is also safe because completion is idempotent by ID.
    navigate(`/quiz/results/${encodeURIComponent(saved.id)}`, { replace: true });
    try { clearMockDraft(sessionStorage, pending.attempt.id); } catch { /* The saved ID wins on the next restore. */ }
    currentDraft.current = null;
  };
  const finishRef = useRef(finish);
  useLayoutEffect(() => { finishRef.current = finish; });
  useEffect(() => {
    if (!attempt) return;
    const tick = () => {
      if (currentDraft.current?.attempt.id !== attempt.id) return;
      const remaining = remainingMockSeconds(deadline);
      setSeconds(remaining);
      if (!remaining || results.some(result => result.id === attempt.id)) finishRef.current('timeout');
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [attempt?.id, deadline, results]);
  useEffect(() => {
    if (!draft && !invalidDraft && validRetry && startedRetry.current !== validRetry.id) {
      startedRetry.current = validRetry.id;
      startRetry();
    }
  }, [draft, invalidDraft, validRetry]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [attempt?.id]);
  useLayoutEffect(() => {
    if (!focusQuestion.current) return;
    focusQuestion.current = false;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [index, listOpen]);
  const changeDraft = (change: (previous: MockDraft) => MockDraft) => {
    const previous = currentDraft.current;
    if (!previous || submitted.current || failedSave.current) return false;
    if (!remainingMockSeconds(previous.deadline)) { finishRef.current('timeout'); return false; }
    return storeDraft(change(previous));
  };
  const goTo = (next: number) => {
    if (!changeDraft(previous => ({ ...previous, index: next }))) return;
    returnFocus.current = null;
    focusQuestion.current = index !== next || listOpen;
    setListOpen(false);
  };
  const openConfirm = (opener: HTMLElement) => {
    returnFocus.current = opener;
    setConfirm(true);
  };
  const discard = () => {
    try { clearMockDraft(sessionStorage); }
    catch { setStorageError('Không thể xóa bản nháp. Hãy thử lại để về màn chọn đề.'); return; }
    currentDraft.current = null;
    returnFocus.current = null;
    setDraft(null);
    setInvalidDraft(false);
    setStorageError('');
    failedSave.current = false;
    setSaveError('');
    setConfirm(false);
    setListOpen(false);
    setDiscardConfirm(false);
    startedRetry.current = null;
    navigate('/mock', { replace: true });
  };
  const storageNotice = storageError && <p role="alert">{storageError}</p>;

  if (invalidDraft) return <div className="empty-state"><h1>Không thể khôi phục lượt đang làm</h1><p>Bản nháp bị hỏng hoặc không còn tương thích. Lịch sử kết quả vẫn được giữ nguyên.</p>{storageNotice}<button className="button primary" onClick={discard}>Bỏ bản nháp và chọn đề</button></div>;

  if (saveError) return <div className="empty-state" role="alert"><h1>Chưa lưu được kết quả</h1><p>{saveError}</p><button className="button primary" onClick={() => finish(Date.now() >= deadline ? 'timeout' : 'manual', true)}>Thử lưu kết quả</button></div>;

  if (draft && params.has('retry') && retryId !== draft.retryId) return <div className="empty-state"><h1>Bạn còn một lượt đang làm</h1><p>{draft.attempt.exam!.title} · {draft.answers.filter(answer => answer !== null).length}/{draft.answers.length} câu đã trả lời. Đồng hồ của lượt này vẫn tiếp tục chạy.</p>{storageNotice}<div className="modal-actions"><button className="button primary" onClick={() => navigate('/mock', { replace: true })}>Tiếp tục lượt đang làm</button><button className="button outline" onClick={discard}>Bỏ lượt và chọn đề khác</button></div></div>;

  if (!draft && params.has('retry')) return validRetry
    ? <div className="empty-state"><h1>Chuẩn bị lượt làm lại</h1>{storageNotice}{storageError && <button className="button primary" onClick={startRetry}>Thử bắt đầu lại</button>}<Link className="button outline" to="/mock">Chọn đề mẫu</Link></div>
    : <div className="empty-state"><h1>Không thể làm lại đề này</h1><p>Không tìm thấy đủ dữ liệu đề và câu hỏi đã lưu.</p><Link className="button primary" to="/mock">Chọn đề mẫu</Link></div>;

  if (!attempt) {
    const selected = scope === 'all' ? mockExam.sections : mockExam.sections.filter(section => section.id === scope);
    const total = selected.reduce((sum, section) => sum + section.questionIds.length, 0);
    const minutes = selected.reduce((sum, section) => sum + section.durationSeconds, 0) / 60;
    const allCount = mockExam.sections.reduce((sum, section) => sum + section.questionIds.length, 0);
    const allMinutes = mockExam.sections.reduce((sum, section) => sum + section.durationSeconds, 0) / 60;
    return <div className="mock-exam-page">
      <header className="page-heading"><div><span className="eyebrow">THI THỬ · NỘI DUNG PROTOTYPE</span><h1>Đề luyện N5 mẫu</h1><p>Luyện một phần hoặc toàn đề, chấm theo số câu đúng.</p></div></header>
      {storageNotice}
      <div className="mock-banner"><GraduationCap size={28} aria-hidden="true"/><div><b>Đề ngắn để luyện tập</b><p>Không phải đề JLPT đầy đủ hoặc điểm quy đổi chính thức. Phần hội thoại dùng transcript để đọc, chưa có âm thanh.</p></div></div>
      <section className="mock-config" aria-labelledby="mock-setup-title">
        <h2 id="mock-setup-title">Chọn phạm vi làm bài</h2>
        <label className="mock-level-label">Cấp độ đề mẫu<select value={level} onChange={event => setLevel(event.target.value)} aria-describedby="mock-availability"><option value="N5">N5 · Có đề mẫu</option><option value="N4">N4 · Chưa có đề mẫu</option></select></label>
        <p id="mock-availability" role="status">{level === 'N5' ? `N5 có ${allCount} câu mẫu. Chọn một phạm vi bên dưới để bắt đầu.` : 'N4 chưa có đề mẫu. Hãy chọn N5 để luyện tập.'}</p>
        <div className="mock-modes" role="group" aria-label="Phạm vi đề mẫu">
          <button className={scope === 'all' ? 'active' : ''} aria-pressed={scope === 'all'} disabled={level !== 'N5'} onClick={() => setScope('all')}><span aria-hidden="true">✦</span><b>Toàn đề mẫu</b><small>{allCount} câu · {mockExam.sections.length} phần · {allMinutes} phút</small></button>
          {mockExam.sections.map((section, i) => <button key={section.id} className={scope === section.id ? 'active' : ''} aria-pressed={scope === section.id} disabled={level !== 'N5'} onClick={() => setScope(section.id)}><span aria-hidden="true">{['文', '読', '会'][i]}</span><b>{section.title}</b><small>{section.description}</small><small>{section.questionIds.length} câu · {section.durationSeconds / 60} phút</small></button>)}
        </div>
        <div className="mock-config-bottom"><p>{level === 'N5' ? `${total} câu · ${minutes} phút cho phạm vi đã chọn` : 'Chưa thể bắt đầu ở cấp độ N4'}</p><button className="button primary" disabled={level !== 'N5' || !total} onClick={start}>Bắt đầu làm đề</button></div>
      </section>
    </div>;
  }

  const exam = attempt.exam!;
  const question = attempt.questions[index];
  const section = exam.sections.find(item => item.questionIds.includes(question.id))!;
  const sectionIndex = section.questionIds.indexOf(question.id);
  const answered = answers.filter(choice => choice !== null).length;
  const skipped = attempt.questions.length - answered;
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return <div className="quiz-active mock-exam-page">
    <div className="quiz-top"><div><span className="eyebrow">THI THỬ · {attempt.level} · {exam.scope === 'all' ? 'TOÀN ĐỀ MẪU' : 'MỘT PHẦN'}</span><h1>{exam.title}</h1></div></div>
    <section className="mock-exam-actions mock-exam-toolbar" aria-label="Thời gian và nộp đề">
      <span className="timer" role="timer" tabIndex={0} aria-live="off" aria-label={`Thời gian còn lại ${time}`}><Clock3 size={18} aria-hidden="true"/><span><span className="mock-timer-label">Còn lại</span><strong>{time}</strong></span></span>
      <button className="button outline" aria-haspopup="dialog" onClick={event => openConfirm(event.currentTarget)}>Nộp bài</button>
    </section>
    <nav className="mock-exam-sections" aria-label="Chuyển phần trong lượt">
      {exam.sections.map(item => <button key={item.id} className={`button ${item.id === section.id ? 'soft' : 'outline'}`} aria-current={item.id === section.id ? 'step' : undefined} onClick={() => goTo(attempt.questions.findIndex(q => q.id === item.questionIds[0]))}>{item.title} ({item.questionIds.length})</button>)}
    </nav>
    <p className="mock-scope-note">{exam.scope === 'all' ? `Nộp bài sẽ chấm toàn bộ ${attempt.questions.length} câu của ${exam.sections.length} phần.` : `Lượt này chỉ chấm ${attempt.questions.length} câu của phần ${section.title}.`}</p>
    <div className="mock-draft-status"><p>Lượt đang làm được lưu trong tab này.</p><button className="button outline" aria-haspopup="dialog" onClick={event => { returnFocus.current = event.currentTarget; setDiscardConfirm(true); }}>Bỏ lượt</button></div>
    {storageNotice}
    <div className="quiz-compact-nav" aria-label="Tiến độ câu hỏi"><div><strong>Câu {index + 1}/{attempt.questions.length}</strong><span>{answered}/{attempt.questions.length} câu đã trả lời</span></div><button className="button outline" aria-haspopup="dialog" onClick={event => { returnFocus.current = event.currentTarget; setListOpen(true); }}>Danh sách câu</button></div>
    <div className="quiz-layout learning-workspace">
      <article className="question-card">
        <div className="question-progress"><i style={{ width: `${(index + 1) / attempt.questions.length * 100}%` }}/></div>
        <span className="pill">Câu {index + 1}/{attempt.questions.length} · {question.level} · {section.title}</span>
        <p className="mock-question-context">{section.description} · Câu {sectionIndex + 1}/{section.questionIds.length} trong phần</p>
        <h2 className="quiz-question" id="quiz-question-heading" ref={heading} tabIndex={-1}>{question.prompt}</h2>
        <fieldset className="option-list quiz-answer-options" role="radiogroup" aria-labelledby="quiz-question-heading"><legend className="sr-only">Chọn một đáp án</legend>
          {question.options.map((option, choice) => <label key={`${question.id}-${choice}`} className={`quiz-option ${answers[index] === choice ? 'chosen' : ''}`}><input type="radio" name={`mock-${attempt.id}-${question.id}`} value={choice} checked={answers[index] === choice} onChange={() => {
            changeDraft(previous => ({ ...previous, answers: previous.answers.map((answer, i) => i === index ? choice : answer) }));
          }}/><span className="quiz-option-text">{String.fromCharCode(65 + choice)}. {option}</span></label>)}
        </fieldset>
        <div className="quiz-controls"><div className="quiz-step-controls"><button className="button outline" disabled={index === 0} onClick={() => goTo(index - 1)}>← Trước</button><button className="button primary" onClick={event => index < attempt.questions.length - 1 ? goTo(index + 1) : openConfirm(event.currentTarget)}>{index === attempt.questions.length - 1 ? 'Hoàn tất' : 'Tiếp theo →'}</button></div><button className={`button quiz-flag-button ${flagged.includes(index) ? 'soft' : 'outline'}`} aria-pressed={flagged.includes(index)} onClick={() => changeDraft(previous => ({ ...previous, flagged: previous.flagged.includes(index) ? previous.flagged.filter(i => i !== index) : [...previous.flagged, index] }))}><Flag size={16} aria-hidden="true"/>{flagged.includes(index) ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}</button></div>
      </article>
      <aside className="question-nav quiz-desktop-nav" aria-labelledby="mock-map-title"><h2 id="mock-map-title">Danh sách câu hỏi</h2><p>{answered}/{attempt.questions.length} đã trả lời</p><QuizQuestionMap attempt={attempt} current={index} answers={answers} flagged={flagged} onSelect={goTo}/></aside>
    </div>
    {listOpen && <ModalDialog titleId="mock-list-title" returnFocus={returnFocus} onClose={() => setListOpen(false)} className="question-list-dialog"><button className="modal-close" aria-label="Đóng danh sách câu" onClick={() => setListOpen(false)}><X aria-hidden="true"/></button><h2 id="mock-list-title">Danh sách câu hỏi</h2><p>{answered} đã trả lời · {skipped} chưa trả lời</p><QuizQuestionMap attempt={attempt} current={index} answers={answers} flagged={flagged} onSelect={goTo}/><button className="button outline" data-dialog-initial-focus onClick={() => setListOpen(false)}>Tiếp tục làm</button></ModalDialog>}
    {confirm && <ModalDialog titleId="mock-submit-title" descriptionId="mock-submit-description" returnFocus={returnFocus} onClose={() => setConfirm(false)}><button className="modal-close" aria-label="Đóng xác nhận nộp đề" onClick={() => setConfirm(false)}><X aria-hidden="true"/></button><h2 id="mock-submit-title">Nộp đề luyện mẫu?</h2><div id="mock-submit-description"><p>Đã trả lời: <b>{answered}/{attempt.questions.length}</b> câu.<br/>Bỏ qua: <b>{skipped}</b> câu chưa trả lời.</p><p>{exam.scope === 'all' ? 'Chấm toàn bộ các phần trong lượt này.' : `Chỉ chấm phần ${section.title}.`} Hết giờ, đề sẽ tự nộp với các lựa chọn hiện tại.</p></div><div className="modal-actions"><button className="button outline" data-dialog-initial-focus onClick={() => setConfirm(false)}>Tiếp tục làm</button><button className="button primary" onClick={() => finish(Date.now() >= deadline ? 'timeout' : 'manual')}>Nộp bài</button></div></ModalDialog>}
    {discardConfirm && <ModalDialog titleId="mock-discard-title" returnFocus={returnFocus} onClose={() => setDiscardConfirm(false)}><h2 id="mock-discard-title">Bỏ lượt đang làm?</h2><p>Đáp án và thời gian của lượt này sẽ bị xóa. Các kết quả đã nộp vẫn được giữ.</p><div className="modal-actions"><button className="button outline" data-dialog-initial-focus onClick={() => setDiscardConfirm(false)}>Tiếp tục làm</button><button className="button primary" onClick={discard}>Bỏ lượt và chọn đề</button></div>{storageNotice}</ModalDialog>}
  </div>;
}
