import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Clock3, Flag, GraduationCap } from 'lucide-react';
import { AccountAttempt, RequireProgressAccount } from './AccountProgress';
import { ModalDialog } from './ModalDialog';
import { QuizQuestionMap } from './QuizQuestionMap';
import type { PrepareQuizSubmission } from './progressApi';
import { createQuizAttempt, quizReview, type QuizAttempt, type QuizResult } from './quiz';
import { createMockAttempt, mockExam, mockQuestions, mockSectionScores } from './mock';
import { clearMockDraft, createMockDraft, finalizeMockDraft, gradeFinalizedMockDraft, readMockDraft, remainingMockSeconds, writeMockDraft, type MockDraft, type MockDraftRead } from './mockDraft';
import type { AuthSession } from './useAuthSession';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/button-link';
import { Badge } from '@/components/ui/badge';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

type MockExamProps = {
  results: QuizResult[]; targetLevel: string; auth: AuthSession; onComplete: PrepareQuizSubmission;
};

export function MockExamPage(props: MockExamProps) {
  const [params] = useSearchParams();
  const retryId = params.get('retry');
  const { auth } = props;
  if (retryId && params.get('source') === 'account') {
    return <RequireProgressAccount auth={auth}>
      {accountId => <AccountAttempt key={`${accountId}:${retryId}`} accountId={accountId} resultId={retryId} refreshSession={auth.retrySession}>
        {retry => <MockExam {...props} retry={retry} replayAccountId={accountId}/>}
      </AccountAttempt>}
    </RequireProgressAccount>;
  }
  return <MockExam {...props} retry={props.results.find(result => result.id === retryId)}/>;
}

function MockExam({ results, targetLevel, auth, onComplete, retry, replayAccountId }: MockExamProps & {
  retry?: QuizResult; replayAccountId?: string;
}) {
  const [params] = useSearchParams();
  const retryId = params.get('retry');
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
  const [saving, setSaving] = useState(false);
  const saveRequest = useRef<AbortController | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [discardConfirm, setDiscardConfirm] = useState(false);
  const [seconds, setSeconds] = useState(() => draft ? remainingMockSeconds(draft.deadline) : 0);
  const startedRetry = useRef<string | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusQuestion = useRef(false);
  const attempt = draft?.attempt;
  const index = draft?.index ?? 0;
  const answers = draft?.answers ?? [];
  const flagged = draft?.flagged ?? [];
  const deadline = draft?.deadline ?? 0;
  const sessionReady = !auth.pending && auth.session.status === 'ready';
  const accountId = auth.session.status === 'ready' ? auth.session.user?.id : undefined;
  const ownerBlocked = Boolean(draft?.accountId && (!sessionReady || draft.accountId !== accountId));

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
  const begin = (next: QuizAttempt, source: string | null, ownerId?: string) => {
    if (currentDraft.current) return;
    let nextDraft: MockDraft;
    try { nextDraft = createMockDraft(next, source, Date.now(), ownerId); }
    catch {
      setStorageError('Đề đã lưu không còn tương thích. Hãy quay về chọn đề mẫu N5 hiện có.');
      return;
    }
    if (!storeDraft(nextDraft)) return;
    setSaveError('');
    setConfirm(false);
    setListOpen(false);
    setSeconds(remainingMockSeconds(nextDraft.deadline));
  };
  const start = (ownerId?: string) => {
    const next = createMockAttempt(scope, level);
    if (next) begin(next, null, ownerId);
  };
  const startRetry = () => {
    if (!validRetry) return;
    const review = quizReview(validRetry, replayAccountId ? [] : mockQuestions);
    if (review) begin(createQuizAttempt(review.map(item => item.question), {
      type: 'mock', level: validRetry.level, exam: validRetry.exam,
    }), validRetry.id, replayAccountId);
  };

  const finish = async (retrySave = false) => {
    const pending = currentDraft.current;
    if (!pending || ownerBlocked || saveRequest.current || (pending.completion && !retrySave)) return;
    // Both the clock and the submit button finalize the same draft before saving.
    const controller = new AbortController();
    saveRequest.current = controller;
    returnFocus.current = null;
    setConfirm(false);
    setListOpen(false);
    setDiscardConfirm(false);
    setSaveError('');
    setSaving(true);
    try {
      const frozen = finalizeMockDraft(pending);
      currentDraft.current = frozen;
      setDraft(frozen);
      try { writeMockDraft(sessionStorage, frozen); }
      catch { throw new Error('Không ghi được trạng thái đã nộp trong tab này. Hãy thử lại trước khi rời trang.'); }

      const existing = !frozen.accountId ? results.find(result => result.id === frozen.attempt.id) : undefined;
      const options = frozen.accountId ? { accountId: frozen.accountId } : { deviceOnly: true };
      const { save } = onComplete(existing ?? gradeFinalizedMockDraft(frozen), options);
      const path = await save(controller.signal);
      if (controller.signal.aborted) return;
      navigate(path, { replace: true });
      try { clearMockDraft(sessionStorage, frozen.attempt.id); } catch { /* A repeat save acknowledges the same result. */ }
      currentDraft.current = null;
    } catch (error) {
      if (!controller.signal.aborted) setSaveError(error instanceof Error ? error.message : 'Vui lòng thử lại.');
    } finally {
      saveRequest.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  };
  const finishRef = useRef(finish);
  useLayoutEffect(() => { finishRef.current = finish; });
  useLayoutEffect(() => () => saveRequest.current?.abort(), []);
  useEffect(() => {
    if (!attempt || draft?.completion || ownerBlocked) return;
    const tick = () => {
      if (currentDraft.current?.attempt.id !== attempt.id) return;
      const remaining = remainingMockSeconds(deadline);
      setSeconds(remaining);
      if (!remaining || (!currentDraft.current?.accountId && results.some(result => result.id === attempt.id))) void finishRef.current();
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [attempt?.id, deadline, draft?.completion, ownerBlocked, results]);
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
    if (!previous || previous.completion || ownerBlocked || saveRequest.current) return false;
    if (!remainingMockSeconds(previous.deadline)) { void finishRef.current(); return false; }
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
  const confirmDiscard = (opener: HTMLElement) => {
    returnFocus.current = opener;
    setDiscardConfirm(true);
  };
  const discard = () => {
    try { clearMockDraft(sessionStorage); }
    catch { setStorageError('Không thể xóa bản nháp. Hãy thử lại để về màn chọn đề.'); return; }
    currentDraft.current = null;
    returnFocus.current = null;
    setDraft(null);
    setInvalidDraft(false);
    setStorageError('');
    setSaveError('');
    setConfirm(false);
    setListOpen(false);
    setDiscardConfirm(false);
    startedRetry.current = null;
    navigate('/mock', { replace: true });
  };
  const storageNotice = storageError && <p role="alert">{storageError}</p>;
  const discardDialog = discardConfirm && <ModalDialog title="Bỏ lượt đang làm?" closeLabel="Đóng xác nhận bỏ lượt" returnFocus={returnFocus} onClose={() => setDiscardConfirm(false)}
    description={<p>Đáp án và thời gian của lượt này sẽ bị xóa. Các kết quả đã nộp vẫn được giữ.</p>}
    footer={<><Button variant="outline" data-dialog-initial-focus onClick={() => setDiscardConfirm(false)}>Tiếp tục làm</Button><Button onClick={discard}>Bỏ lượt và chọn đề</Button></>}>{storageNotice}</ModalDialog>;

  if (invalidDraft) return <div className="empty-state"><h1>Không thể khôi phục lượt đang làm</h1><p>Bản nháp bị hỏng hoặc không còn tương thích. Lịch sử kết quả vẫn được giữ nguyên.</p>{storageNotice}<Button onClick={discard}>Bỏ bản nháp và chọn đề</Button></div>;

  if (ownerBlocked) {
    if (auth.pending || auth.session.status === 'checking') return <p className="empty-state mock-draft-owner" role="status">Đang kiểm tra phiên đăng nhập…</p>;
    if (auth.session.status === 'error') return <div className="empty-state mock-draft-owner"><p role="alert">{auth.session.message}</p><Button onClick={auth.retrySession}>Thử lại</Button></div>;
    return <div className="empty-state mock-draft-owner">
      <h1>Lượt này thuộc tài khoản khác</h1>
      <p role="alert">Đăng nhập lại bằng tài khoản đã bắt đầu lượt thi để tiếp tục. Bản nháp đang được giữ trong tab này.</p>
      <div className="flex flex-wrap justify-center gap-2"><ButtonLink to="/auth">Mở tài khoản</ButtonLink><Button variant="outline" onClick={event => confirmDiscard(event.currentTarget)}>Bỏ lượt</Button></div>
      {discardDialog}
    </div>;
  }

  if (draft?.completion) return <div className="empty-state mock-save-status">
    <h1>{saving ? 'Đang lưu kết quả' : 'Chưa lưu được kết quả'}</h1>
    {saving ? <p role="status">Đang lưu lượt thi đã nộp…</p> : <>
      <p role="alert">{saveError || 'Lượt thi đã chốt trong tab này. Thử lại để lưu kết quả.'}</p>
      <div className="modal-actions"><Button onClick={() => void finish(true)}>Thử lại</Button>{draft.accountId && <ButtonLink variant="outline" to="/auth">Mở tài khoản</ButtonLink>}</div>
    </>}
  </div>;

  if (draft && params.has('retry') && retryId !== draft.retryId) return <div className="empty-state"><h1>Bạn còn một lượt đang làm</h1><p>{draft.attempt.exam!.title} · {draft.answers.filter(answer => answer !== null).length}/{draft.answers.length} câu đã trả lời. Đồng hồ của lượt này vẫn tiếp tục chạy.</p>{storageNotice}<div className="modal-actions"><Button onClick={() => navigate('/mock', { replace: true })}>Tiếp tục lượt đang làm</Button><Button variant="outline" onClick={discard}>Bỏ lượt và chọn đề khác</Button></div></div>;

  if (!draft && params.has('retry')) return validRetry
    ? <div className="empty-state"><h1>Chuẩn bị lượt làm lại</h1>{storageNotice}{storageError && <Button onClick={startRetry}>Thử bắt đầu lại</Button>}<ButtonLink variant="outline" to="/mock">Chọn đề mẫu</ButtonLink></div>
    : <div className="empty-state"><h1>Không thể làm lại đề này</h1><p>Không tìm thấy đủ dữ liệu đề và câu hỏi đã lưu.</p><ButtonLink to="/mock">Chọn đề mẫu</ButtonLink></div>;

  if (!attempt) {
    const selected = scope === 'all' ? mockExam.sections : mockExam.sections.filter(section => section.id === scope);
    const total = selected.reduce((sum, section) => sum + section.questionIds.length, 0);
    const minutes = selected.reduce((sum, section) => sum + section.durationSeconds, 0) / 60;
    const allCount = mockExam.sections.reduce((sum, section) => sum + section.questionIds.length, 0);
    const allMinutes = mockExam.sections.reduce((sum, section) => sum + section.durationSeconds, 0) / 60;
    return <div className="mock-exam-page">
      <header className="page-heading"><div><span className="eyebrow">THI THỬ · NỘI DUNG PROTOTYPE</span><h1>Đề luyện N5 mẫu</h1><p>Luyện một phần hoặc toàn đề, chấm theo số câu đúng.</p></div></header>
      {storageNotice}
      {(auth.pending || auth.session.status === 'checking') && <p role="status">Đang kiểm tra phiên đăng nhập…</p>}
      {auth.session.status === 'error' && <div className="empty-state"><p role="alert">{auth.session.message}</p><div className="modal-actions"><Button onClick={auth.retrySession}>Thử lại</Button><Button variant="outline" onClick={() => start()}>Làm trên thiết bị</Button></div></div>}
      <div className="mock-banner"><GraduationCap size={28} aria-hidden="true"/><div><b>Đề ngắn để luyện tập</b><p>Không phải đề JLPT đầy đủ hoặc điểm quy đổi chính thức. Phần hội thoại dùng transcript để đọc, chưa có âm thanh.</p></div></div>
      <section className="mock-config" aria-labelledby="mock-setup-title">
        <h2 id="mock-setup-title">Chọn phạm vi làm bài</h2>
        <label className="mock-level-label">Cấp độ đề mẫu<NativeSelect value={level} onChange={event => setLevel(event.target.value)} aria-describedby="mock-availability"><NativeSelectOption value="N5">N5 · Có đề mẫu</NativeSelectOption><NativeSelectOption value="N4">N4 · Chưa có đề mẫu</NativeSelectOption></NativeSelect></label>
        <p id="mock-availability" role="status">{level === 'N5' ? `N5 có ${allCount} câu mẫu. Chọn một phạm vi bên dưới để bắt đầu.` : 'N4 chưa có đề mẫu. Hãy chọn N5 để luyện tập.'}</p>
        <div className="mock-modes" role="group" aria-label="Phạm vi đề mẫu">
          <button className={scope === 'all' ? 'active' : ''} aria-pressed={scope === 'all'} disabled={level !== 'N5'} onClick={() => setScope('all')}><span aria-hidden="true">✦</span><b>Toàn đề mẫu</b><small>{allCount} câu · {mockExam.sections.length} phần · {allMinutes} phút</small></button>
          {mockExam.sections.map((section, i) => <button key={section.id} className={scope === section.id ? 'active' : ''} aria-pressed={scope === section.id} disabled={level !== 'N5'} onClick={() => setScope(section.id)}><span aria-hidden="true">{['文', '読', '会'][i]}</span><b>{section.title}</b><small>{section.description}</small><small>{section.questionIds.length} câu · {section.durationSeconds / 60} phút</small></button>)}
        </div>
        <div className="mock-config-bottom"><p>{level === 'N5' ? `${total} câu · ${minutes} phút cho phạm vi đã chọn` : 'Chưa thể bắt đầu ở cấp độ N4'}</p><Button disabled={level !== 'N5' || !total || !sessionReady} onClick={() => start(accountId)}>Bắt đầu làm đề</Button></div>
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
      <Button variant="outline" aria-haspopup="dialog" onClick={event => openConfirm(event.currentTarget)}>Nộp bài</Button>
    </section>
    <nav className="mock-exam-sections" aria-label="Chuyển phần trong lượt">
      {exam.sections.map(item => <Button key={item.id} variant={item.id === section.id ? 'secondary' : 'outline'} aria-current={item.id === section.id ? 'step' : undefined} onClick={() => goTo(attempt.questions.findIndex(q => q.id === item.questionIds[0]))}>{item.title} ({item.questionIds.length})</Button>)}
    </nav>
    <p className="mock-scope-note">{exam.scope === 'all' ? `Nộp bài sẽ chấm toàn bộ ${attempt.questions.length} câu của ${exam.sections.length} phần.` : `Lượt này chỉ chấm ${attempt.questions.length} câu của phần ${section.title}.`}</p>
    <div className="mock-draft-status"><p>Lượt đang làm được lưu trong tab này.</p><Button variant="outline" aria-haspopup="dialog" onClick={event => confirmDiscard(event.currentTarget)}>Bỏ lượt</Button></div>
    {storageNotice}
    <div className="quiz-compact-nav" aria-label="Tiến độ câu hỏi"><div><strong>Câu {index + 1}/{attempt.questions.length}</strong><span>{answered}/{attempt.questions.length} câu đã trả lời</span></div><Button variant="outline" aria-haspopup="dialog" onClick={event => { returnFocus.current = event.currentTarget; setListOpen(true); }}>Danh sách câu</Button></div>
    <div className="quiz-layout learning-workspace">
      <article className="question-card">
        <div className="question-progress"><i style={{ width: `${(index + 1) / attempt.questions.length * 100}%` }}/></div>
        <Badge variant="secondary">Câu {index + 1}/{attempt.questions.length} · {question.level} · {section.title}</Badge>
        <p className="mock-question-context">{section.description} · Câu {sectionIndex + 1}/{section.questionIds.length} trong phần</p>
        <h2 className="quiz-question" id="quiz-question-heading" ref={heading} tabIndex={-1}>{question.prompt}</h2>
        <fieldset className="option-list quiz-answer-options" role="radiogroup" aria-labelledby="quiz-question-heading"><legend className="sr-only">Chọn một đáp án</legend>
          {question.options.map((option, choice) => <label key={`${question.id}-${choice}`} className={`quiz-option ${answers[index] === choice ? 'chosen' : ''}`}><input type="radio" name={`mock-${attempt.id}-${question.id}`} value={choice} checked={answers[index] === choice} onChange={() => {
            changeDraft(previous => ({ ...previous, answers: previous.answers.map((answer, i) => i === index ? choice : answer) }));
          }}/><span className="quiz-option-text">{String.fromCharCode(65 + choice)}. {option}</span></label>)}
        </fieldset>
        <div className="quiz-controls"><div className="quiz-step-controls"><Button variant="outline" disabled={index === 0} onClick={() => goTo(index - 1)}>← Trước</Button><Button onClick={event => index < attempt.questions.length - 1 ? goTo(index + 1) : openConfirm(event.currentTarget)}>{index === attempt.questions.length - 1 ? 'Hoàn tất' : 'Tiếp theo →'}</Button></div><Button variant={flagged.includes(index) ? 'secondary' : 'outline'} className="quiz-flag-button" aria-pressed={flagged.includes(index)} onClick={() => changeDraft(previous => ({ ...previous, flagged: previous.flagged.includes(index) ? previous.flagged.filter(i => i !== index) : [...previous.flagged, index] }))}><Flag size={16} aria-hidden="true"/>{flagged.includes(index) ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}</Button></div>
      </article>
      <aside className="question-nav quiz-desktop-nav" aria-labelledby="mock-map-title"><h2 id="mock-map-title">Danh sách câu hỏi</h2><p>{answered}/{attempt.questions.length} đã trả lời</p><QuizQuestionMap attempt={attempt} current={index} answers={answers} flagged={flagged} onSelect={goTo}/></aside>
    </div>
    {listOpen && <ModalDialog title="Danh sách câu hỏi" closeLabel="Đóng danh sách câu" returnFocus={returnFocus} onClose={() => setListOpen(false)}
      description={<p>{answered} đã trả lời · {skipped} chưa trả lời</p>}
      footer={<Button variant="outline" data-dialog-initial-focus onClick={() => setListOpen(false)}>Tiếp tục làm</Button>}>
      <QuizQuestionMap attempt={attempt} current={index} answers={answers} flagged={flagged} onSelect={goTo}/>
    </ModalDialog>}
    {confirm && <ModalDialog title="Nộp đề luyện mẫu?" closeLabel="Đóng xác nhận nộp đề" returnFocus={returnFocus} onClose={() => setConfirm(false)}
      description={<><p>Đã trả lời: <b>{answered}/{attempt.questions.length}</b> câu.<br/>Bỏ qua: <b>{skipped}</b> câu chưa trả lời.</p><p>{exam.scope === 'all' ? 'Chấm toàn bộ các phần trong lượt này.' : `Chỉ chấm phần ${section.title}.`} Hết giờ, đề sẽ tự nộp với các lựa chọn hiện tại.</p></>}
      footer={<><Button variant="outline" data-dialog-initial-focus onClick={() => setConfirm(false)}>Tiếp tục làm</Button><Button onClick={() => void finish()}>Nộp bài</Button></>}/>}
    {discardDialog}
  </div>;
}
