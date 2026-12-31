import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Clock3, GraduationCap } from 'lucide-react';
import { AccountAttempt, RequireProgressAccount } from './AccountProgress';
import { ModalDialog } from './ModalDialog';
import type { PrepareQuizSubmission } from './progressApi';
import { createQuizAttempt, quizReview, type QuizAttempt, type QuizResult } from './quiz';
import { createMockAttempt, mockExam, mockQuestions, mockSectionScores } from './mock';
import { clearMockDraft, createMockDraft, finalizeMockDraft, gradeFinalizedMockDraft, readMockDraft, remainingMockSeconds, writeMockDraft, type MockDraft, type MockDraftRead } from './mockDraft';
import { QuizTitle, QuizWorkspace } from './QuizWorkspace';
import type { AuthSession } from './useAuthSession';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/button-link';
import { ChoiceButton } from '@/components/choice-button';
import { EmptyState, Eyebrow, Heading } from '@/components/page';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

type MockExamProps = {
  results: QuizResult[]; targetLevel: string; auth: AuthSession; onComplete: PrepareQuizSubmission;
};

export default function MockExamPage(props: MockExamProps) {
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
  const storageNotice = storageError && <p role="alert" className="mb-4 font-semibold text-destructive">{storageError}</p>;
  const discardDialog = discardConfirm && <ModalDialog title="Bỏ lượt đang làm?" closeLabel="Đóng xác nhận bỏ lượt" returnFocus={returnFocus} onClose={() => setDiscardConfirm(false)}
    description={<p>Đáp án và thời gian của lượt này sẽ bị xóa. Các kết quả đã nộp vẫn được giữ.</p>}
    footer={<><Button variant="outline" data-dialog-initial-focus onClick={() => setDiscardConfirm(false)}>Tiếp tục làm</Button><Button onClick={discard}>Bỏ lượt và chọn đề</Button></>}>{storageNotice}</ModalDialog>;

  if (invalidDraft) return <EmptyState page title="Không thể khôi phục lượt đang làm" action={<Button onClick={discard}>Bỏ bản nháp và chọn đề</Button>}>
    <p>Bản nháp bị hỏng hoặc không còn tương thích. Lịch sử kết quả vẫn được giữ nguyên.</p>{storageNotice}</EmptyState>;

  if (ownerBlocked) return <div data-part="mock-draft-owner">
    {auth.pending || auth.session.status === 'checking' ? <EmptyState role="status">Đang kiểm tra phiên đăng nhập…</EmptyState>
      : auth.session.status === 'error' ? <EmptyState action={<Button onClick={auth.retrySession}>Thử lại</Button>}><p role="alert">{auth.session.message}</p></EmptyState>
      : <EmptyState page title="Lượt này thuộc tài khoản khác"
        action={<><ButtonLink to="/auth">Mở tài khoản</ButtonLink><Button variant="outline" onClick={event => confirmDiscard(event.currentTarget)}>Bỏ lượt</Button></>}>
        <p role="alert">Đăng nhập lại bằng tài khoản đã bắt đầu lượt thi để tiếp tục. Bản nháp đang được giữ trong tab này.</p></EmptyState>}
    {discardDialog}
  </div>;

  if (draft?.completion) return <div data-part="mock-save-status"><EmptyState page title={saving ? 'Đang lưu kết quả' : 'Chưa lưu được kết quả'}
    action={!saving && <><Button onClick={() => void finish(true)}>Thử lại</Button>{draft.accountId && <ButtonLink variant="outline" to="/auth">Mở tài khoản</ButtonLink>}</>}>
    {saving ? <p role="status">Đang lưu lượt thi đã nộp…</p>
      : <p role="alert">{saveError || 'Lượt thi đã chốt trong tab này. Thử lại để lưu kết quả.'}</p>}
  </EmptyState></div>;

  if (draft && params.has('retry') && retryId !== draft.retryId) return <EmptyState page title="Bạn còn một lượt đang làm"
    action={<><Button onClick={() => navigate('/mock', { replace: true })}>Tiếp tục lượt đang làm</Button><Button variant="outline" onClick={discard}>Bỏ lượt và chọn đề khác</Button></>}>
    <p>{draft.attempt.exam!.title} · {draft.answers.filter(answer => answer !== null).length}/{draft.answers.length} câu đã trả lời. Đồng hồ của lượt này vẫn tiếp tục chạy.</p>{storageNotice}</EmptyState>;

  if (!draft && params.has('retry')) return validRetry
    ? <EmptyState page title="Chuẩn bị lượt làm lại" action={<>{storageError && <Button onClick={startRetry}>Thử bắt đầu lại</Button>}<ButtonLink variant="outline" to="/mock">Chọn đề mẫu</ButtonLink></>}>{storageNotice}</EmptyState>
    : <EmptyState page title="Không thể làm lại đề này" action={<ButtonLink to="/mock">Chọn đề mẫu</ButtonLink>}>Không tìm thấy đủ dữ liệu đề và câu hỏi đã lưu.</EmptyState>;

  if (!attempt) {
    const selected = scope === 'all' ? mockExam.sections : mockExam.sections.filter(section => section.id === scope);
    const total = selected.reduce((sum, section) => sum + section.questionIds.length, 0);
    const minutes = selected.reduce((sum, section) => sum + section.durationSeconds, 0) / 60;
    const allCount = mockExam.sections.reduce((sum, section) => sum + section.questionIds.length, 0);
    const allMinutes = mockExam.sections.reduce((sum, section) => sum + section.durationSeconds, 0) / 60;
    const scopes = [
      { id: 'all', glyph: '✦', title: 'Toàn đề mẫu', description: '', facts: `${allCount} câu · ${mockExam.sections.length} phần · ${allMinutes} phút` },
      ...mockExam.sections.map((section, i) => ({ id: section.id, glyph: ['文', '読', '会'][i], title: section.title, description: section.description,
        facts: `${section.questionIds.length} câu · ${section.durationSeconds / 60} phút` })),
    ];
    return <>
      <Heading eyebrow="THI THỬ · NỘI DUNG PROTOTYPE" title="Đề luyện N5 mẫu" sub="Luyện một phần hoặc toàn đề, chấm theo số câu đúng."/>
      {storageNotice}
      {(auth.pending || auth.session.status === 'checking') && <p role="status" className="mb-4 text-muted-foreground">Đang kiểm tra phiên đăng nhập…</p>}
      {auth.session.status === 'error' && <EmptyState className="mb-4" action={<><Button onClick={auth.retrySession}>Thử lại</Button><Button variant="outline" onClick={() => start()}>Làm trên thiết bị</Button></>}>
        <p role="alert">{auth.session.message}</p></EmptyState>}
      <Alert role="note" className="mb-4 border-primary/25 bg-secondary p-4"><GraduationCap className="size-5 text-primary" aria-hidden="true"/>
        <AlertTitle className="font-semibold">Đề ngắn để luyện tập</AlertTitle>
        <AlertDescription>Không phải đề JLPT đầy đủ hoặc điểm quy đổi chính thức. Phần hội thoại dùng transcript để đọc, chưa có âm thanh.</AlertDescription></Alert>
      <Card role="region" aria-labelledby="mock-setup-title">
        <CardContent className="grid gap-4">
          <h2 id="mock-setup-title" className="text-lg font-bold">Chọn phạm vi làm bài</h2>
          <label data-part="mock-level-label" className="grid max-w-72 gap-2 font-semibold">Cấp độ đề mẫu<NativeSelect value={level} onChange={event => setLevel(event.target.value)} aria-describedby="mock-availability"><NativeSelectOption value="N5">N5 · Có đề mẫu</NativeSelectOption><NativeSelectOption value="N4">N4 · Chưa có đề mẫu</NativeSelectOption></NativeSelect></label>
          <p id="mock-availability" role="status" className="text-muted-foreground">{level === 'N5' ? `N5 có ${allCount} câu mẫu. Chọn một phạm vi bên dưới để bắt đầu.` : 'N4 chưa có đề mẫu. Hãy chọn N5 để luyện tập.'}</p>
          <div data-part="mock-modes" role="group" aria-label="Phạm vi đề mẫu" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {scopes.map(({ id, glyph, title, description, facts }) => <ChoiceButton key={id} selected={scope === id} disabled={level !== 'N5'} onClick={() => setScope(id)}>
              <span aria-hidden="true" className="font-jp text-2xl text-primary">{glyph}</span>
              <b className="text-[15px] font-semibold">{title}</b>
              {description && <small className="text-[13px] text-muted-foreground">{description}</small>}
              <small className="text-[13px] text-muted-foreground">{facts}</small>
            </ChoiceButton>)}
          </div>
        </CardContent>
        <CardFooter data-part="mock-config-bottom" className="flex-wrap justify-between gap-3">
          <p>{level === 'N5' ? `${total} câu · ${minutes} phút cho phạm vi đã chọn` : 'Chưa thể bắt đầu ở cấp độ N4'}</p>
          <Button disabled={level !== 'N5' || !total || !sessionReady} onClick={() => start(accountId)}>Bắt đầu làm đề</Button>
        </CardFooter>
      </Card>
    </>;
  }

  const exam = attempt.exam!;
  const question = attempt.questions[index];
  const section = exam.sections.find(item => item.questionIds.includes(question.id))!;
  const sectionIndex = section.questionIds.indexOf(question.id);
  const answered = answers.filter(choice => choice !== null).length;
  const skipped = attempt.questions.length - answered;
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return <>
    <QuizTitle eyebrow={<Eyebrow>THI THỬ · {attempt.level} · {exam.scope === 'all' ? 'TOÀN ĐỀ MẪU' : 'MỘT PHẦN'}</Eyebrow>} title={exam.title}/>
    <section data-part="mock-exam-toolbar" aria-label="Thời gian và nộp đề"
      className="sticky top-17 z-20 mb-4 flex items-center justify-between gap-3 rounded-xl border bg-card p-3 pl-4 shadow-sm">
      <span role="timer" tabIndex={0} aria-live="off" aria-label={`Thời gian còn lại ${time}`} className="flex items-center gap-2.5 rounded-md">
        <Clock3 className="size-5 text-primary" aria-hidden="true"/>
        <span className="text-muted-foreground max-sm:sr-only">Còn lại</span><strong className="text-xl tabular-nums">{time}</strong></span>
      <Button variant="outline" aria-haspopup="dialog" onClick={event => openConfirm(event.currentTarget)}>Nộp bài</Button>
    </section>
    <nav data-part="mock-exam-sections" aria-label="Chuyển phần trong lượt" className="mb-3 flex flex-wrap gap-2">
      {exam.sections.map(item => <Button key={item.id} variant={item.id === section.id ? 'secondary' : 'outline'} aria-current={item.id === section.id ? 'step' : undefined} onClick={() => goTo(attempt.questions.findIndex(q => q.id === item.questionIds[0]))}>{item.title} ({item.questionIds.length})</Button>)}
    </nav>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-muted-foreground">
      <p>{exam.scope === 'all' ? `Nộp bài sẽ chấm toàn bộ ${attempt.questions.length} câu của ${exam.sections.length} phần.` : `Lượt này chỉ chấm ${attempt.questions.length} câu của phần ${section.title}.`} Lượt đang làm được lưu trong tab này.</p>
      <Button variant="link" aria-haspopup="dialog" onClick={event => confirmDiscard(event.currentTarget)}>Bỏ lượt</Button>
    </div>
    {storageNotice}
    <QuizWorkspace attempt={attempt} index={index} answers={answers} flagged={flagged} topic={section.title} heading={heading}
      note={`${section.description} · Câu ${sectionIndex + 1}/${section.questionIds.length} trong phần`}
      listOpen={listOpen} returnFocus={returnFocus} onListOpen={setListOpen}
      onAnswer={choice => { changeDraft(previous => ({ ...previous, answers: previous.answers.map((answer, i) => i === index ? choice : answer) })); }}
      onFlag={() => { changeDraft(previous => ({ ...previous, flagged: previous.flagged.includes(index) ? previous.flagged.filter(i => i !== index) : [...previous.flagged, index] })); }}
      onSelect={goTo} onFinish={openConfirm}/>
    {confirm && <ModalDialog title="Nộp đề luyện mẫu?" closeLabel="Đóng xác nhận nộp đề" returnFocus={returnFocus} onClose={() => setConfirm(false)}
      description={<><p>Đã trả lời: <b>{answered}/{attempt.questions.length}</b> câu.<br/>Bỏ qua: <b>{skipped}</b> câu chưa trả lời.</p><p>{exam.scope === 'all' ? 'Chấm toàn bộ các phần trong lượt này.' : `Chỉ chấm phần ${section.title}.`} Hết giờ, đề sẽ tự nộp với các lựa chọn hiện tại.</p></>}
      footer={<><Button variant="outline" data-dialog-initial-focus onClick={() => setConfirm(false)}>Tiếp tục làm</Button><Button onClick={() => void finish()}>Nộp bài</Button></>}/>}
    {discardDialog}
  </>;
}
