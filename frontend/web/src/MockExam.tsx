import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Clock3, Flag, GraduationCap, X } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { QuizQuestionMap } from './QuizQuestionMap';
import { createQuizAttempt, gradeQuiz, quizReview, type QuizAttempt, type QuizResult } from './quiz';
import { createMockAttempt, mockExam, mockQuestions, mockSectionScores } from './mock';

export function MockExamPage({ results, targetLevel, onComplete }: {
  results: QuizResult[]; targetLevel: string; onComplete: (result: QuizResult) => void;
}) {
  const [params] = useSearchParams();
  const retryId = params.get('retry');
  const retry = results.find(result => result.id === retryId);
  if (params.has('retry') && (!retry || !mockSectionScores(retry))) return <div className="empty-state">
    <h1>Không thể làm lại đề này</h1><p>Không tìm thấy đủ dữ liệu đề và câu hỏi đã lưu.</p><Link className="button primary" to="/mock">Chọn đề mẫu</Link>
  </div>;
  return <MockExamSession key={retryId ?? 'setup'} retry={retry} targetLevel={targetLevel} onComplete={onComplete}/>;
}

function MockExamSession({ retry, targetLevel, onComplete }: {
  retry?: QuizResult; targetLevel: string; onComplete: (result: QuizResult) => void;
}) {
  const navigate = useNavigate();
  const [level, setLevel] = useState(targetLevel === 'N4' ? 'N4' : 'N5');
  const [scope, setScope] = useState('all');
  const [attempt, setAttempt] = useState<QuizAttempt | null>(() => {
    const review = retry && quizReview(retry, mockQuestions);
    return review ? createQuizAttempt(review.map(item => item.question), { type: 'mock', level: retry!.level, exam: retry!.exam }) : null;
  });
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => attempt?.questions.map(() => null) ?? []);
  const choices = useRef(answers);
  const [flagged, setFlagged] = useState<number[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [deadline, setDeadline] = useState(() => attempt ? Date.now() + attempt.exam!.durationSeconds * 1000 : 0);
  const [seconds, setSeconds] = useState(() => attempt?.exam?.durationSeconds ?? 0);
  const submitted = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusQuestion = useRef(false);

  const start = () => {
    const next = createMockAttempt(scope, level);
    if (!next) return;
    submitted.current = false;
    choices.current = next.questions.map(() => null);
    setAnswers(choices.current);
    setIndex(0);
    setFlagged([]);
    setConfirm(false);
    setListOpen(false);
    setSeconds(next.exam!.durationSeconds);
    setDeadline(Date.now() + next.exam!.durationSeconds * 1000);
    setAttempt(next);
  };

  const finish = (reason: 'manual' | 'timeout') => {
    if (!attempt || submitted.current) return;
    // Both the clock and manual submission acquire this guard before saving.
    submitted.current = true;
    returnFocus.current = null;
    const result = { ...gradeQuiz(attempt, choices.current), completionReason: reason };
    setConfirm(false);
    setListOpen(false);
    onComplete(result);
    navigate(`/quiz/results/${encodeURIComponent(result.id)}`);
  };
  // Keep the clock independent of React render frequency and read the latest choices.
  const finishRef = useRef(finish);
  useLayoutEffect(() => { finishRef.current = finish; });
  useEffect(() => {
    if (!attempt) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) finishRef.current('timeout');
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [attempt, deadline]);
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
  const goTo = (next: number) => {
    returnFocus.current = null;
    focusQuestion.current = index !== next || listOpen;
    setIndex(next);
    setListOpen(false);
  };
  const openConfirm = (opener: HTMLElement) => {
    returnFocus.current = opener;
    setConfirm(true);
  };

  if (!attempt) {
    const selected = scope === 'all' ? mockExam.sections : mockExam.sections.filter(section => section.id === scope);
    const total = selected.reduce((sum, section) => sum + section.questionIds.length, 0);
    const minutes = selected.reduce((sum, section) => sum + section.durationSeconds, 0) / 60;
    const allCount = mockExam.sections.reduce((sum, section) => sum + section.questionIds.length, 0);
    const allMinutes = mockExam.sections.reduce((sum, section) => sum + section.durationSeconds, 0) / 60;
    return <div className="mock-exam-page">
      <header className="page-heading"><div><span className="eyebrow">THI THỬ · NỘI DUNG PROTOTYPE</span><h1>Đề luyện N5 mẫu</h1><p>Luyện một phần hoặc toàn đề, chấm theo số câu đúng.</p></div></header>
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
    <div className="quiz-compact-nav" aria-label="Tiến độ câu hỏi"><div><strong>Câu {index + 1}/{attempt.questions.length}</strong><span>{answered}/{attempt.questions.length} câu đã trả lời</span></div><button className="button outline" aria-haspopup="dialog" onClick={event => { returnFocus.current = event.currentTarget; setListOpen(true); }}>Danh sách câu</button></div>
    <div className="quiz-layout learning-workspace">
      <article className="question-card">
        <div className="question-progress"><i style={{ width: `${(index + 1) / attempt.questions.length * 100}%` }}/></div>
        <span className="pill">Câu {index + 1}/{attempt.questions.length} · {question.level} · {section.title}</span>
        <p className="mock-question-context">{section.description} · Câu {sectionIndex + 1}/{section.questionIds.length} trong phần</p>
        <h2 className="quiz-question" id="quiz-question-heading" ref={heading} tabIndex={-1}>{question.prompt}</h2>
        <fieldset className="option-list quiz-answer-options" role="radiogroup" aria-labelledby="quiz-question-heading"><legend className="sr-only">Chọn một đáp án</legend>
          {question.options.map((option, choice) => <label key={`${question.id}-${choice}`} className={`quiz-option ${answers[index] === choice ? 'chosen' : ''}`}><input type="radio" name={`mock-${attempt.id}-${question.id}`} value={choice} checked={answers[index] === choice} onChange={() => {
            choices.current = choices.current.map((previous, i) => i === index ? choice : previous);
            setAnswers(choices.current);
          }}/><span className="quiz-option-text">{String.fromCharCode(65 + choice)}. {option}</span></label>)}
        </fieldset>
        <div className="quiz-controls"><div className="quiz-step-controls"><button className="button outline" disabled={index === 0} onClick={() => goTo(index - 1)}>← Trước</button><button className="button primary" onClick={event => index < attempt.questions.length - 1 ? goTo(index + 1) : openConfirm(event.currentTarget)}>{index === attempt.questions.length - 1 ? 'Hoàn tất' : 'Tiếp theo →'}</button></div><button className={`button quiz-flag-button ${flagged.includes(index) ? 'soft' : 'outline'}`} aria-pressed={flagged.includes(index)} onClick={() => setFlagged(previous => previous.includes(index) ? previous.filter(i => i !== index) : [...previous, index])}><Flag size={16} aria-hidden="true"/>{flagged.includes(index) ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}</button></div>
      </article>
      <aside className="question-nav quiz-desktop-nav" aria-labelledby="mock-map-title"><h2 id="mock-map-title">Danh sách câu hỏi</h2><p>{answered}/{attempt.questions.length} đã trả lời</p><QuizQuestionMap attempt={attempt} current={index} answers={answers} flagged={flagged} onSelect={goTo}/></aside>
    </div>
    {listOpen && <ModalDialog titleId="mock-list-title" returnFocus={returnFocus} onClose={() => setListOpen(false)} className="question-list-dialog"><button className="modal-close" aria-label="Đóng danh sách câu" onClick={() => setListOpen(false)}><X aria-hidden="true"/></button><h2 id="mock-list-title">Danh sách câu hỏi</h2><p>{answered} đã trả lời · {skipped} chưa trả lời</p><QuizQuestionMap attempt={attempt} current={index} answers={answers} flagged={flagged} onSelect={goTo}/><button className="button outline" data-dialog-initial-focus onClick={() => setListOpen(false)}>Tiếp tục làm</button></ModalDialog>}
    {confirm && <ModalDialog titleId="mock-submit-title" descriptionId="mock-submit-description" returnFocus={returnFocus} onClose={() => setConfirm(false)}><button className="modal-close" aria-label="Đóng xác nhận nộp đề" onClick={() => setConfirm(false)}><X aria-hidden="true"/></button><h2 id="mock-submit-title">Nộp đề luyện mẫu?</h2><div id="mock-submit-description"><p>Đã trả lời: <b>{answered}/{attempt.questions.length}</b> câu.<br/>Bỏ qua: <b>{skipped}</b> câu chưa trả lời.</p><p>{exam.scope === 'all' ? 'Chấm toàn bộ các phần trong lượt này.' : `Chỉ chấm phần ${section.title}.`} Hết giờ, đề sẽ tự nộp với các lựa chọn hiện tại.</p></div><div className="modal-actions"><button className="button outline" data-dialog-initial-focus onClick={() => setConfirm(false)}>Tiếp tục làm</button><button className="button primary" onClick={() => finish(Date.now() >= deadline ? 'timeout' : 'manual')}>Nộp bài</button></div></ModalDialog>}
  </div>;
}
