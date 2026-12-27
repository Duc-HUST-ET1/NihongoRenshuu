import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { lessons, questionsForLesson } from './data';
import { Heading } from './Heading';
import { isApiLessonId, loadLesson, loadQuestions } from './learningApi';
import { LearningResourceStatus, useLearningResource } from './LearningResource';
import { ListeningPlayer } from './ListeningPlayer';
import { ListeningTranscript } from './ListeningTranscript';
import { ReadingPassage } from './ReadingPassage';
import { reviewCards, type ReviewSource } from './review';

// Lessons served by an API take their questions from it, like their own quiz does.
async function loadReview(lessonIds: string, signal: AbortSignal) {
  const sources = await Promise.all(lessonIds.split(',').map(async (id): Promise<ReviewSource> => {
    if (!isApiLessonId(id)) {
      return { lesson: lessons.find(lesson => lesson.id === id)!, questions: questionsForLesson(id) };
    }
    const [lesson, questions] = await Promise.all([loadLesson(id, signal), loadQuestions(id, signal)]);
    return { lesson, questions };
  }));
  return reviewCards(sources);
}

export function ReviewQuiz({ lessonIds, onExit }: { lessonIds: string; onExit: () => void }) {
  const resource = useLearningResource(lessonIds, loadReview);
  const [index, setIndex] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const exit = <button className="button outline" onClick={onExit}>Kết thúc</button>;
  const data = resource.state.status === 'ready' ? resource.state.data : undefined;

  if (!data || !data.cards.length) return <>
    <Heading eyebrow="TRẮC NGHIỆM" title="Ôn tập" action={exit}/>
    {data ? <div className="empty-state">Các mục này chưa có câu trắc nghiệm. Hãy ôn bằng flashcard.</div>
      : <LearningResourceStatus resource={resource} label="câu hỏi ôn tập"/>}
  </>;

  const { cards, withoutQuestions } = data;
  const card = cards[index % cards.length];
  const { question } = card;
  return <>
    <Heading eyebrow={`TRẮC NGHIỆM · ${index + 1}/${cards.length}`} title="Ôn tập" action={exit}
      sub={withoutQuestions.length ? `Bỏ qua vì chưa có câu hỏi: ${withoutQuestions.join(', ')}.` : undefined}/>
    <div className="session-card">
      <span className="pill">{question.skill} · {question.level}</span>
      {card.passage && <ReadingPassage text={card.passage}/>}
      {card.listening && <ListeningPlayer key={card.lessonId} audioPath={card.listening.audioPath}/>}
      <div className="review-question">{question.prompt}</div>
      <div className="review-options">{question.options.map((option, i) =>
        <button key={`${question.id}:${i}`} aria-pressed={pick === i} disabled={revealed} onClick={() => setPick(i)}
          className={`quiz-option ${pick === i ? 'chosen' : ''} ${revealed && i === question.answer ? 'answer-correct' : ''}`}>
          <span>{String.fromCharCode(65 + i)}</span>{option}
        </button>)}
      </div>
      {revealed ? <div className="session-answer">
        <b>{pick === question.answer ? 'Chính xác!' : `Đáp án: ${question.options[question.answer]}`}</b>
        <p>{question.explanation}</p>
        {card.listening && <ListeningTranscript transcript={card.listening.transcript}/>}
      </div> : <button className="button primary" disabled={pick === null} onClick={() => setRevealed(true)}>Kiểm tra đáp án</button>}
    </div>
    {revealed && <div className="session-actions">
      <button className="button outline" onClick={() => { setIndex((index + 1) % cards.length); setPick(null); setRevealed(false); }}>
        <RotateCcw size={16}/> Câu tiếp theo
      </button>
    </div>}
  </>;
}
