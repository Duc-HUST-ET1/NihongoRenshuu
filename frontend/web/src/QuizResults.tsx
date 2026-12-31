import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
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

const missedRetryLabel = 'Luyện lại câu sai và bỏ qua';
const resultCategories = { lesson: 'LUYỆN THEO BÀI', custom: 'KIỂM TRA TỰ CHỌN', mock: 'THI THỬ', mixed: 'BÀI LUYỆN MẪU' };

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

  return <li className="quiz-history-row" data-result-id={result.id}>
    <div className="quiz-history-copy"><Title>{title}</Title><p>{score.label} · {result.level}</p>
      {time && <time dateTime={result.submittedAt}>{time}</time>}
      {score.percentage === null && <p className="quiz-history-note">Chưa có tổng số câu hợp lệ để tính tỷ lệ.</p>}
    </div>
    <div className="quiz-history-actions">
      {score.percentage !== null && <span className="score-tag" aria-label={`Tỷ lệ đúng ${score.percentage}%`}>{score.percentage}%</span>}
      <ButtonLink variant="outline" to={resultPath(result.id)}
        aria-label={grouped ? `${linkLabel} · ${title} · ${score.label}` : undefined}
        onFocus={grouped ? event => {
          if (event.currentTarget.matches(':focus-visible')) {
            event.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          }
        } : undefined}>{linkLabel}</ButtonLink>
    </div>
    {retries.length > 0 && <ul className="quiz-history-retries" role="list" aria-label="Lượt luyện lại theo kỹ năng">
      {retries.map(retry => <QuizHistoryResult key={retry.id} result={retry} resultPath={resultPath} nested />)}
    </ul>}
  </li>;
}

export function QuizHistory({ results, legacy, groupSkillRetries = false, resultPath = deviceResultPath }: {
  results: QuizResult[]; legacy: number[]; groupSkillRetries?: boolean; resultPath?: (id: string) => string;
}) {
  if (!results.length && !legacy.length) return <div className="empty-state">Chưa có kết quả nào. Hãy thử bài kiểm tra đầu tiên!</div>;
  return <ul className="history-list quiz-history-list">
    {groupSkillRetries
      ? groupQuizHistory(results).map(({ result, retries }) => <QuizHistoryResult key={result.id} result={result} retries={retries} resultPath={resultPath} />)
      : results.slice().reverse().map(result => <QuizHistoryResult key={result.id} result={result} resultPath={resultPath} />)}
    {legacy.slice().reverse().map((correctCount, index) => <li className="quiz-history-row" key={`legacy-${index}`}>
      <div className="quiz-history-copy"><h3>Kết quả đã lưu trước đây / thi thử</h3><p>{quizScore({ correctCount }).label}</p><p className="quiz-history-note">Chưa lưu tổng số câu và lựa chọn từng câu.</p></div>
    </li>)}
  </ul>;
}

export function QuizResultPage({ results, account = false, accountProgressPath }: {
  results: QuizResult[]; account?: boolean; accountProgressPath?: string;
}) {
  const { resultId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = getLessonReturnTo(location.state);
  const result = results.find(item => item.id === resultId);
  if (!result) return <div className="empty-state"><h1>Không tìm thấy kết quả</h1><p>Lượt luyện này không còn trong lịch sử trên thiết bị.</p><ButtonLink to="/quiz">Về Kiểm tra</ButtonLink></div>;
  const lessonState = createLessonNavigationState(returnTo, getApiLessonNavigation(location.state, result.lessonId));
  const retryQuery = `?retry=${encodeURIComponent(result.id)}${account ? '&source=account' : ''}`;
  return <QuizResultView key={result.id} result={result} lessonState={lessonState} account={account} accountProgressPath={accountProgressPath}
    onRetry={() => navigate(`${result.type === 'mock' ? '/mock' : '/quiz'}${retryQuery}`, { state: lessonState })}/>;
}

export function QuizResultView({ result, onRetry, lessonState, account = false, accountProgressPath = '/progress' }: {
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
  return <div className="quiz-result-page">
    <header className="page-heading"><div><span className="eyebrow">{resultCategories[result.type] ?? resultCategories.custom} · {result.level}</span><h1>{result.type === 'mock' ? 'Kết quả đề luyện mẫu' : 'Kết quả luyện tập'}</h1><p>{resultTitle(result, lessons)}</p></div></header>
    <section className="result-banner quiz-result-summary" aria-label="Tóm tắt kết quả">
      <div className="quiz-result-score"><h2>{score.label}</h2>
        {review && <dl className="quiz-result-counts"><div><dt>Câu sai</dt><dd>{wrong}</dd></div><div><dt>Bỏ qua</dt><dd>{skipped}</dd></div></dl>}
      </div>
      {score.percentage !== null ? <div className="quiz-result-percentage"><strong>{score.percentage}%</strong><span>Tỷ lệ đúng</span></div>
        : <p className="quiz-result-no-rate">Chưa có tổng số câu hợp lệ để tính tỷ lệ.</p>}
    </section>
    {result.type === 'mock' && <p className="mock-completion-note">{result.completionReason === 'timeout' ? 'Đã tự nộp khi hết giờ.' : 'Đã nộp bài.'} Điểm thô: mỗi câu đúng được tính một câu, câu sai hoặc bỏ qua không được tính.</p>}
    <p className="quiz-result-note">Kết quả phục vụ luyện tập, không phải điểm quy đổi hoặc dự đoán kết quả JLPT chính thức.</p>
    <div className="session-actions result-actions">
      {missedCount > 0 && <ButtonLink to={`/quiz?retry=${encodeURIComponent(result.id)}&mode=missed${account ? '&source=account' : ''}`} state={lessonState}>{missedRetryLabel} ({missedCount} câu)</ButtonLink>}
      {wrong > 0 && <Button variant={missedCount ? 'outline' : 'default'} onClick={reviewWrong}>Ôn câu sai ({wrong})</Button>}
      {review && <Button variant={wrong || missedCount ? 'outline' : 'default'} onClick={onRetry}><RotateCcw size={16} aria-hidden="true"/> Làm lại</Button>}
      {result.lessonId && <ButtonLink variant="outline" to={`/learn/${encodeURIComponent(result.lessonId)}`} state={lessonState}>Về bài học</ButtonLink>}
      {result.type === 'mock' && <ButtonLink variant="outline" to="/mock">Chọn đề mẫu</ButtonLink>}
      {account && <ButtonLink variant="outline" to={accountProgressPath}>Về Tiến độ</ButtonLink>}
      <ButtonLink variant="outline" to="/quiz">Về Kiểm tra</ButtonLink>
    </div>
    {sectionScores && <section className="result-breakdown mock-section-results" aria-labelledby="mock-section-results-title"><h2 id="mock-section-results-title">Kết quả theo phần</h2><dl>{sectionScores.map(section => <div key={section.id} data-section-id={section.id}><dt>{section.title}</dt><dd><strong>{section.correctCount}/{section.totalCount} câu đúng</strong><span>{section.wrongCount} sai · {section.skippedCount} bỏ qua</span></dd></div>)}</dl></section>}
    {skillScores && <section className="result-breakdown" aria-labelledby="quiz-skill-results-title">
      <h2 id="quiz-skill-results-title">Kết quả theo kỹ năng</h2>
      <dl>{skillScores.map(({ skillId, skill, correctCount, totalCount, wrongCount, skippedCount, missedQuestions }) => <div key={skillId}>
        <dt>{skill}</dt>
        <dd>
          <strong>{correctCount}/{totalCount} câu đúng</strong>
          <span>{wrongCount} sai · {skippedCount} bỏ qua</span>
          {missedQuestions.length > 0 && <ButtonLink variant="outline" className="skill-retry-link"
            to={`/quiz?retry=${encodeURIComponent(result.id)}&mode=missed&skill=${skillId}${account ? '&source=account' : ''}`}
            state={lessonState} aria-label={`Luyện lại ${skill} (${missedQuestions.length} câu)`}
            onFocus={event => {
              if (event.currentTarget.matches(':focus-visible')) {
                event.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'instant' });
              }
            }}>Luyện lại ({missedQuestions.length} câu)</ButtonLink>}
        </dd>
      </div>)}</dl>
    </section>}
    {isListeningMaterial(result.listening) && <section aria-labelledby="listening-transcript-title">
      <div className="section-title"><h2 id="listening-transcript-title">Lời thoại</h2></div>
      <ListeningPlayer audioPath={result.listening.audioPath} />
      <ListeningTranscript transcript={result.listening.transcript} />
    </section>}
    {review ? <section className="quiz-result-review" aria-labelledby="quiz-review-heading">
      <div className="section-title"><div><span className="eyebrow">XEM LẠI</span><h2 id="quiz-review-heading" ref={reviewHeading} tabIndex={-1}>Giải thích từng câu</h2></div></div>
      {result.passage && <ReadingPassage text={result.passage} />}
      <div className="review-filters" role="group" aria-label="Lọc câu hỏi">
        {([{ value: 'all', label: 'Tất cả', count: review.length }, { value: 'incorrect', label: 'Câu sai', count: wrong }, { value: 'skipped', label: 'Bỏ qua', count: skipped }] as const).map(item =>
          <Button key={item.value} variant={filter === item.value ? 'secondary' : 'outline'} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>{item.label} ({item.count})</Button>)}
      </div>
      <p className="review-filter-count" role="status">Đang hiển thị {visible.length}/{review.length} câu</p>
      {visible.length ? visible.map(({ question, number, choice, status }) => {
        const sourceId = result.type === 'mixed' && status !== 'correct' && isCourseLessonId(question.lessonId) ? question.lessonId : undefined;
        return <article className="answer-review" key={question.id} data-question-id={question.id} data-answer-state={status}>
          <span className={`answer-state ${status === 'correct' ? 'good' : status === 'incorrect' ? 'bad' : 'skipped'}`}>{status === 'correct' ? 'Đúng' : status === 'incorrect' ? 'Sai' : 'Bỏ qua'} · Câu {number}</span>
          <h3>{question.prompt}</h3>
          <dl className="answer-choices"><div><dt>Bạn chọn</dt><dd>{choice === null ? 'Chưa trả lời' : `${String.fromCharCode(65 + choice)}. ${question.options[choice]}`}</dd></div><div><dt>Đáp án đúng</dt><dd>{String.fromCharCode(65 + question.answer)}. {question.options[question.answer]}</dd></div></dl>
          <p className="answer-explanation"><b>Giải thích:</b> {question.explanation}</p>
          {sourceId && <ButtonLink variant="outline" className="answer-lesson-link" to={`/learn/${encodeURIComponent(sourceId)}`}
            state={lessonState} aria-label={`Mở bài học ${lessons.find(lesson => lesson.id === sourceId)?.title ?? sourceId}`}>Mở bài học</ButtonLink>}
        </article>;
      }) : <div className="empty-state">{filter === 'incorrect' ? 'Không có câu sai trong lượt luyện này.' : 'Không có câu bỏ qua trong lượt luyện này.'}</div>}
    </section> : <div className="empty-state result-summary-only"><h2>Chỉ có bản tóm tắt</h2><p>Lượt này chưa có đủ dữ liệu để xác minh lựa chọn và giải thích từng câu. Số câu đúng đã lưu vẫn được giữ lại.</p></div>}
  </div>;
}
