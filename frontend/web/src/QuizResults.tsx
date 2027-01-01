import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, Minus, RotateCcw, X } from 'lucide-react';
import { questions } from './data';
import { isCourseLessonId } from './learningApi';
import { useCatalogLessons } from './lessonCatalog';
import type { LibraryLesson } from './libraryFilters';
import { groupQuizHistory, missedQuizQuestions, mixedSkillScores, n5MixedQuizTitle, quizReview, quizScore, type QuizResult } from './quiz';
import { mockSectionScores } from './mock';
import { ReadingPassage } from './ReadingPassage';
import { ListeningPlayer } from './ListeningPlayer';
import { ListeningTranscript } from './ListeningTranscript';
import { isListeningMaterial } from './listening';
import { createLessonNavigationState, getApiLessonNavigation, getLessonReturnTo, type LessonNavigationState } from './lessonNavigation';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/button-link';
import { EmptyState, Heading, SectionHeading } from '@/components/page';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const missedRetryLabel = 'Luyện lại câu sai và bỏ qua';
const answerStates = {
  correct: { label: 'Đúng', icon: Check, tone: 'text-success' },
  incorrect: { label: 'Sai', icon: X, tone: 'text-destructive' },
  skipped: { label: 'Bỏ qua', icon: Minus, tone: 'text-muted-foreground' },
};
const resultCategories = { lesson: 'LUYỆN THEO BÀI', custom: 'KIỂM TRA TỰ CHỌN', mock: 'THI THỬ', mixed: 'KANJI · TỪ VỰNG · NGỮ PHÁP' };

function resultTitle(result: QuizResult, lessons: LibraryLesson[]) {
  if (result.type === 'mock') return `Thi thử · ${result.exam?.title ?? 'Đề mẫu đã lưu'} · ${result.exam?.scope === 'all' ? 'Toàn đề mẫu' : result.exam?.sections[0]?.title ?? 'Một phần'}`;
  if (result.type === 'mixed') return n5MixedQuizTitle(result.retrySkill);
  if (result.type !== 'lesson') return 'Bài kiểm tra tự chọn';
  const lessonTitle = result.lessonTitle ?? lessons.find(lesson => lesson.id === result.lessonId)?.title ?? 'Bài học đã lưu';
  return result.missedRetryOf ? `${missedRetryLabel} · ${lessonTitle}` : `Luyện bài: ${lessonTitle}`;
}

function resultTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null
    : date.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

const historyRow = 'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card p-4 shadow-xs';

// Tabbing to a link below the fold must not leave it under the phone's tab bar.
function keepFocusVisible({ currentTarget }: FocusEvent<HTMLElement>) {
  if (currentTarget.matches(':focus-visible')) currentTarget.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

const deviceResultPath = (id: string) => `/quiz/results/${encodeURIComponent(id)}`;

function QuizHistoryResult({ result, retries = [], nested = false, resultPath }: {
  result: QuizResult; retries?: QuizResult[]; nested?: boolean; resultPath: (id: string) => string;
}) {
  const score = quizScore(result);
  const time = resultTime(result.submittedAt);
  const title = resultTitle(result, useCatalogLessons().lessons);
  const linkLabel = quizReview(result, questions) ? 'Xem chi tiết' : 'Xem tóm tắt';
  const grouped = nested || retries.length > 0;
  const Title = nested ? 'h4' : 'h3';

  return <li data-part="quiz-history-row" data-result-id={result.id} className={cn(historyRow, nested && 'rounded-lg bg-accent shadow-none')}>
    <div data-part="quiz-history-copy" className="grid min-w-0 flex-1 basis-52 gap-0.5"><Title className="text-[15px] font-semibold wrap-anywhere">{title}</Title><p className="text-sm text-muted-foreground">{score.label} · {result.level}</p>
      {time && <time dateTime={result.submittedAt} className="text-[13px] text-muted-foreground">{time}</time>}
      {score.percentage === null && <p className="text-[13px] text-muted-foreground">Chưa có tổng số câu hợp lệ để tính tỷ lệ.</p>}
    </div>
    <div data-part="quiz-history-actions" className="flex items-center gap-3">
      {score.percentage !== null && <Badge variant="secondary" data-part="score-tag" className="text-sm tabular-nums" aria-label={`Tỷ lệ đúng ${score.percentage}%`}>{score.percentage}%</Badge>}
      <ButtonLink variant="outline" to={resultPath(result.id)}
        aria-label={grouped ? `${linkLabel} · ${title} · ${score.label}` : undefined}
        onFocus={grouped ? keepFocusVisible : undefined}>{linkLabel}</ButtonLink>
    </div>
    {retries.length > 0 && <ul data-part="quiz-history-retries" role="list" aria-label="Lượt luyện lại theo kỹ năng" className="grid w-full gap-2 border-l-2 border-primary/30 pl-3">
      {retries.map(retry => <QuizHistoryResult key={retry.id} result={retry} resultPath={resultPath} nested />)}
    </ul>}
  </li>;
}

export function QuizHistory({ results, legacy, groupSkillRetries = false, resultPath = deviceResultPath }: {
  results: QuizResult[]; legacy: number[]; groupSkillRetries?: boolean; resultPath?: (id: string) => string;
}) {
  if (!results.length && !legacy.length) return <EmptyState>Chưa có kết quả nào. Hãy thử bài kiểm tra đầu tiên!</EmptyState>;
  return <ul data-part="quiz-history-list" className="grid gap-2.5">
    {groupSkillRetries
      ? groupQuizHistory(results).map(({ result, retries }) => <QuizHistoryResult key={result.id} result={result} retries={retries} resultPath={resultPath} />)
      : results.slice().reverse().map(result => <QuizHistoryResult key={result.id} result={result} resultPath={resultPath} />)}
    {legacy.slice().reverse().map((correctCount, index) => <li data-part="quiz-history-row" className={historyRow} key={`legacy-${index}`}>
      <div data-part="quiz-history-copy" className="grid gap-0.5"><h3 className="text-[15px] font-semibold">Kết quả đã lưu trước đây / thi thử</h3><p className="text-sm text-muted-foreground">{quizScore({ correctCount }).label}</p><p className="text-[13px] text-muted-foreground">Chưa lưu tổng số câu và lựa chọn từng câu.</p></div>
    </li>)}
  </ul>;
}

export default function QuizResultPage({ results, account = false, accountProgressPath }: {
  results: QuizResult[]; account?: boolean; accountProgressPath?: string;
}) {
  const { resultId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = getLessonReturnTo(location.state);
  const result = results.find(item => item.id === resultId);
  if (!result) return <EmptyState page title="Không tìm thấy kết quả" action={<ButtonLink to="/quiz">Về Kiểm tra</ButtonLink>}>Lượt luyện này không còn trong lịch sử trên thiết bị.</EmptyState>;
  const lessonState = createLessonNavigationState(returnTo, getApiLessonNavigation(location.state, result.lessonId));
  const retryQuery = `?retry=${encodeURIComponent(result.id)}${account ? '&source=account' : ''}`;
  return <QuizResultView key={result.id} result={result} lessonState={lessonState} account={account} accountProgressPath={accountProgressPath}
    onRetry={() => navigate(`${result.type === 'mock' ? '/mock' : '/quiz'}${retryQuery}`, { state: lessonState })}/>;
}

function QuizResultView({ result, onRetry, lessonState, account = false, accountProgressPath = '/progress' }: {
  result: QuizResult; onRetry: () => void; lessonState: LessonNavigationState; account?: boolean; accountProgressPath?: string;
}) {
  const { lessons } = useCatalogLessons();
  const [filter, setFilter] = useState<'all' | 'incorrect' | 'skipped'>('all');
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const score = quizScore(result);
  const review = quizReview(result, questions);
  const missedCount = missedQuizQuestions(result)?.length ?? 0;
  const sectionScores = mockSectionScores(result);
  const skillScores = result.type === 'mixed' && result.level === 'N5' && (!account || result.missedRetryOf === undefined)
    ? mixedSkillScores(review) : null;
  const wrong = review?.filter(item => item.status === 'incorrect').length ?? 0;
  const skipped = review?.filter(item => item.status === 'skipped').length ?? 0;
  const visible = review?.filter(item => filter === 'all' || item.status === filter) ?? [];
  useEffect(() => {
    window.scrollTo({ top: 0 });
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [result.id]);
  const reviewWrong = () => {
    setFilter('incorrect');
    requestAnimationFrame(() => {
      reviewHeading.current?.scrollIntoView({ block: 'start' });
      reviewHeading.current?.focus({ preventScroll: true });
    });
  };
  const breakdown = '*:flex *:flex-wrap *:items-center *:justify-between *:gap-x-6 *:gap-y-2 *:border-t *:py-3.5 [&_dd]:flex [&_dd]:flex-wrap [&_dd]:items-center [&_dd]:gap-x-4 [&_dd]:gap-y-2 [&_dd_span]:text-muted-foreground [&_dt]:font-semibold';
  return <div data-part="quiz-result-page">
    <Heading eyebrow={`${resultCategories[result.type] ?? resultCategories.custom} · ${result.level}`} title={result.type === 'mock' ? 'Kết quả đề luyện mẫu' : 'Kết quả luyện tập'} sub={resultTitle(result, lessons)}/>
    <section data-part="quiz-result-summary" aria-label="Tóm tắt kết quả" className="flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-feature p-6 text-white shadow-xl shadow-feature/20 md:p-8">
      <div data-part="quiz-result-score" className="grid gap-4"><h2 className="text-2xl font-bold">{score.label}</h2>
        {review && <dl data-part="quiz-result-counts" className="flex gap-8 [&_dd]:text-xl [&_dd]:font-bold [&_dt]:text-sm [&_dt]:text-white/85"><div><dt>Câu sai</dt><dd>{wrong}</dd></div><div><dt>Bỏ qua</dt><dd>{skipped}</dd></div></dl>}
      </div>
      {score.percentage !== null ? <div data-part="quiz-result-percentage" className="grid justify-items-end"><strong className="text-5xl font-bold tabular-nums">{score.percentage}%</strong><span className="text-sm text-white/85">Tỷ lệ đúng</span></div>
        : <p className="text-white/85">Chưa có tổng số câu hợp lệ để tính tỷ lệ.</p>}
    </section>
    <div className="mt-4 grid gap-1 text-sm text-muted-foreground">
      {result.type === 'mock' && <p data-part="mock-completion-note">{result.completionReason === 'timeout' ? 'Đã tự nộp khi hết giờ.' : 'Đã nộp bài.'} Điểm thô: mỗi câu đúng được tính một câu, câu sai hoặc bỏ qua không được tính.</p>}
      <p>Kết quả phục vụ luyện tập, không phải điểm quy đổi hoặc dự đoán kết quả JLPT chính thức.</p>
    </div>
    <div data-part="result-actions" className="mt-5 flex flex-wrap gap-2.5 *:max-w-full *:max-sm:w-full">
      {missedCount > 0 && <ButtonLink to={`/quiz?retry=${encodeURIComponent(result.id)}&mode=missed${account ? '&source=account' : ''}`} state={lessonState}>{missedRetryLabel} ({missedCount} câu)</ButtonLink>}
      {wrong > 0 && <Button variant={missedCount ? 'outline' : 'default'} onClick={reviewWrong}>Ôn câu sai ({wrong})</Button>}
      {review && <Button variant={wrong || missedCount ? 'outline' : 'default'} onClick={onRetry}><RotateCcw aria-hidden="true"/> Làm lại</Button>}
      {result.lessonId && <ButtonLink variant="outline" to={`/learn/${encodeURIComponent(result.lessonId)}`} state={lessonState}>Về bài học</ButtonLink>}
      {result.type === 'mock' && <ButtonLink variant="outline" to="/mock">Chọn đề mẫu</ButtonLink>}
      {account && <ButtonLink variant="outline" to={accountProgressPath}>Về Tiến độ</ButtonLink>}
      <ButtonLink variant="outline" to="/quiz">Về Kiểm tra</ButtonLink>
    </div>
    {sectionScores && <Card data-part="mock-section-results" role="region" aria-labelledby="mock-section-results-title" className="mt-6"><CardContent>
      <h2 id="mock-section-results-title" className="mb-3 text-lg font-bold">Kết quả theo phần</h2>
      <dl className={breakdown}>{sectionScores.map(section => <div key={section.id} data-section-id={section.id}><dt>{section.title}</dt><dd><strong>{section.correctCount}/{section.totalCount} câu đúng</strong><span>{section.wrongCount} sai · {section.skippedCount} bỏ qua</span></dd></div>)}</dl>
    </CardContent></Card>}
    {skillScores && <Card role="region" aria-labelledby="quiz-skill-results-title" className="mt-6"><CardContent>
      <h2 id="quiz-skill-results-title" className="mb-3 text-lg font-bold">Kết quả theo kỹ năng</h2>
      <dl className={breakdown}>{skillScores.map(({ skillId, skill, correctCount, totalCount, wrongCount, skippedCount, missedQuestions }) => <div key={skillId}>
        <dt>{skill}</dt>
        <dd>
          <strong>{correctCount}/{totalCount} câu đúng</strong>
          <span>{wrongCount} sai · {skippedCount} bỏ qua</span>
          {missedQuestions.length > 0 && <ButtonLink variant="outline" data-part="skill-retry-link"
            to={`/quiz?retry=${encodeURIComponent(result.id)}&mode=missed&skill=${skillId}${account ? '&source=account' : ''}`}
            state={lessonState} aria-label={`Luyện lại ${skill} (${missedQuestions.length} câu)`}
            onFocus={keepFocusVisible}>Luyện lại ({missedQuestions.length} câu)</ButtonLink>}
        </dd>
      </div>)}</dl>
    </CardContent></Card>}
    {isListeningMaterial(result.listening) && <section aria-labelledby="listening-transcript-title">
      <SectionHeading title="Lời thoại" id="listening-transcript-title"/>
      <ListeningPlayer audioPath={result.listening.audioPath} />
      <div className="mt-3 rounded-xl border bg-card px-4 [&_dl>:first-child]:border-t-0"><ListeningTranscript transcript={result.listening.transcript} /></div>
    </section>}
    {review ? <section aria-labelledby="quiz-review-heading">
      <SectionHeading eyebrow="XEM LẠI" title="Giải thích từng câu" id="quiz-review-heading" headingRef={reviewHeading}/>
      {result.passage && <div className="mb-4"><ReadingPassage text={result.passage} /></div>}
      <div data-part="review-filters" role="group" aria-label="Lọc câu hỏi" className="flex flex-wrap gap-2">
        {([{ value: 'all', label: 'Tất cả', count: review.length }, { value: 'incorrect', label: 'Câu sai', count: wrong }, { value: 'skipped', label: 'Bỏ qua', count: skipped }] as const).map(item =>
          <Button key={item.value} variant={filter === item.value ? 'secondary' : 'outline'} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>{item.label} ({item.count})</Button>)}
      </div>
      <p className="my-3 text-sm text-muted-foreground" role="status">Đang hiển thị {visible.length}/{review.length} câu</p>
      <div className="grid gap-3">{visible.length ? visible.map(({ question, number, choice, status }) => {
        const sourceId = result.type === 'mixed' && status !== 'correct' && isCourseLessonId(question.lessonId) ? question.lessonId : undefined;
        const { label, icon: StatusIcon, tone } = answerStates[status];
        return <Card role="article" data-part="answer-review" key={question.id} data-question-id={question.id} data-answer-state={status}><CardContent className="grid justify-items-start gap-3 text-[15px]">
          <span className={cn('flex items-center gap-1.5 text-sm font-bold', tone)}><StatusIcon className="size-4" aria-hidden="true"/>{label} · Câu {number}</span>
          <h3 className="font-jp text-lg leading-relaxed font-medium">{question.prompt}</h3>
          <dl data-part="answer-choices" className="grid w-full gap-2.5 sm:grid-cols-2 *:rounded-lg *:bg-muted *:px-4 *:py-3 [&_dt]:text-[13px] [&_dt]:text-muted-foreground"><div><dt>Bạn chọn</dt><dd>{choice === null ? 'Chưa trả lời' : `${String.fromCharCode(65 + choice)}. ${question.options[choice]}`}</dd></div><div><dt>Đáp án đúng</dt><dd>{String.fromCharCode(65 + question.answer)}. {question.options[question.answer]}</dd></div></dl>
          <p data-part="answer-explanation" className="text-muted-foreground"><b className="text-foreground">Giải thích:</b> {question.explanation}</p>
          {sourceId && <ButtonLink variant="outline" data-part="answer-lesson-link" to={`/learn/${encodeURIComponent(sourceId)}`}
            state={lessonState} aria-label={`Mở bài học ${lessons.find(lesson => lesson.id === sourceId)?.title ?? sourceId}`}>Mở bài học</ButtonLink>}
        </CardContent></Card>;
      }) : <EmptyState>{filter === 'incorrect' ? 'Không có câu sai trong lượt luyện này.' : 'Không có câu bỏ qua trong lượt luyện này.'}</EmptyState>}</div>
    </section> : <div data-part="result-summary-only" className="mt-8"><EmptyState title="Chỉ có bản tóm tắt">Lượt này chưa có đủ dữ liệu để xác minh lựa chọn và giải thích từng câu. Số câu đúng đã lưu vẫn được giữ lại.</EmptyState></div>}
  </div>;
}
