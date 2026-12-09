import { Flag } from 'lucide-react';
import type { QuizAttempt } from './quiz';

export function QuizQuestionMap({attempt,current,answers,flagged,onSelect}:{attempt:QuizAttempt;current:number;answers:(number|null)[];flagged:number[];onSelect:(index:number)=>void}) {
 return <div className="qmap quiz-question-map">{attempt.questions.map((question,index)=>{
  const isAnswered=answers[index]!==null;
  const isFlagged=flagged.includes(index);
  const isCurrent=index===current;
  const label=`Câu ${index+1}${isCurrent?', hiện tại':''}, ${isAnswered?'đã trả lời':'chưa trả lời'}${isFlagged?', đã đánh dấu':''}`;
  return <button key={question.id} aria-label={label} aria-current={isCurrent?'step':undefined} className={`${isCurrent?'current':''} ${isAnswered?'answered':''} ${isFlagged?'flagged':''}`} onClick={()=>onSelect(index)}>
   <span className="question-map-number" aria-hidden="true">{index+1}{isFlagged&&<Flag size={14}/>}</span>
   <span className="question-map-status" aria-hidden="true">{isAnswered?'Đã trả lời':'Chưa trả lời'}</span>
   <span className="question-map-current" aria-hidden="true">{isCurrent?'Hiện tại':isFlagged?'Đánh dấu':'\u00a0'}</span>
  </button>;
 })}</div>;
}
