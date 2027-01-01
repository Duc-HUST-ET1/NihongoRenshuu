import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Play } from 'lucide-react';
import { ButtonLink } from '@/components/button-link';
import { BackLink, EmptyState, Eyebrow, Heading, SectionHeading } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { AccountAttempt, RequireProgressAccount } from './AccountProgress';
import { lessonSkills, questions, questionsForLesson, sampleLessons, type Lesson, type Question } from './data';
import { isApiLessonId, LearningApiError, loadLesson, loadN5MixedQuestions, loadQuestions, n5MixedPractice } from './learningApi';
import { LearningResourceStatus, useLearningResource } from './LearningResource';
import { useCatalogLessons } from './lessonCatalog';
import { createLessonNavigationState, getApiLessonNavigation, getLessonReturnTo } from './lessonNavigation';
import { isListeningMaterial } from './listening';
import { ListeningPlayer } from './ListeningPlayer';
import { ModalDialog } from './ModalDialog';
import type { Prefs } from './prefs';
import { accountAttemptPath, QuizSessionUnavailable, type PrepareQuizSubmission, type QuizSubmission } from './progressApi';
import { createQuizAttempt, gradeQuiz, missedQuizQuestions, mixedSkillScores, n5MixedQuizTitle, n5MixedTitle, parseMixedSkillId, quizReview, type QuizAttempt, type QuizResult, type QuizScope } from './quiz';
import { QuizHistory } from './QuizResults';
import { QuizTitle, QuizWorkspace } from './QuizWorkspace';
import { ReadingPassage } from './ReadingPassage';
import type { AuthSession } from './useAuthSession';

type QuizPreset = { questions: Question[]; scope: QuizScope };

function QuizRetryError({message,resultId,account=false}:{message:string;resultId?:string;account?:boolean}) {
 const {state}=useLocation();
 return <EmptyState page role="alert" title="Không thể làm lại lượt này"
  action={<ButtonLink to={resultId?(account?accountAttemptPath(resultId):`/quiz/results/${encodeURIComponent(resultId)}`):'/progress'} state={state}>{resultId?'Về kết quả':'Về Tiến độ'}</ButtonLink>}>{message}</EmptyState>;
}

export default function QuizPage({prefs,onComplete,auth}:{prefs:Prefs;onComplete:PrepareQuizSubmission;auth:AuthSession}) {
 const [params]=useSearchParams();
 const {state}=useLocation();
 if(params.has('retry')||params.get('mode')==='missed'||params.has('skill')){
  const retryId=params.get('retry');
  if(params.get('source')==='account'&&retryId){
   return <RequireProgressAccount auth={auth}>
    {accountId=><AccountAttempt key={`${accountId}:${retryId}`} accountId={accountId} resultId={retryId} refreshSession={auth.retrySession}>
     {result=><QuizRetrySession prefs={prefs} result={result} onComplete={onComplete} account/>}
    </AccountAttempt>}
   </RequireProgressAccount>;
  }
  const result=retryId?prefs.quizResults.find(item=>item.id===retryId):undefined;
  if(!result)return <QuizRetryError message="Không tìm thấy lượt luyện gốc trong lịch sử trên thiết bị này."/>;
  return <QuizRetrySession prefs={prefs} result={result} onComplete={onComplete}/>;
 }

 if(params.get('practice')===n5MixedPractice){
  return <N5MixedQuizSession prefs={prefs} onComplete={onComplete}/>;
 }
 const lessonId=params.get('lessonId')??undefined;
 if(lessonId&&(isApiLessonId(lessonId)||getApiLessonNavigation(state,lessonId))){
  return <ApiQuizSession key={lessonId} lessonId={lessonId} prefs={prefs} onComplete={onComplete}/>;
 }
 return <QuizSession key={lessonId===undefined?'custom':`lesson:${lessonId}`} prefs={prefs} lessonId={lessonId} lesson={sampleLessons.find(item=>item.id===lessonId)} lessonQuestions={questionsForLesson(lessonId)} onComplete={onComplete}/>;
}

function QuizRetrySession({prefs,result,onComplete,account=false}:{prefs:Prefs;result:QuizResult;onComplete:PrepareQuizSubmission;account?:boolean}){
 const [params]=useSearchParams();
 const fallbackTitle=useCatalogLessons().lessons.find(item=>item.id===result.lessonId)?.title;
 const missed=params.get('mode')==='missed';
 const skillParam=params.get('skill');
 const skill=parseMixedSkillId(skillParam);
 if(skillParam!==null&&!skill)return <QuizRetryError resultId={result.id} account={account} message="Kỹ năng cần luyện lại không hợp lệ."/>;
 if(skill&&(!missed||result.type!=='mixed'||result.level!=='N5')){
  return <QuizRetryError resultId={result.id} account={account} message="Luyện lại theo kỹ năng cần một kết quả Luyện tổng hợp N5 và chế độ luyện câu sai hoặc bỏ qua."/>;
 }
 if(account&&skill&&result.missedRetryOf!==undefined){
  return <QuizRetryError resultId={result.id} account message="Hãy chọn kỹ năng từ kết quả Luyện tổng hợp N5 gốc hoặc chọn Làm lại cho lượt này."/>;
 }
 const skillScore=skill?mixedSkillScores(quizReview(result,[]))?.find(score=>score.skillId===skill):undefined;
 const selected=skill?skillScore?.missedQuestions
  :missed?missedQuizQuestions(result)
  :result.type==='mock'?null:quizReview(result,account?[]:questions)?.map(item=>item.question);
 if(!selected){
  const message=skill?'Cần bản chụp câu hỏi, kỹ năng và lựa chọn đã lưu đầy đủ của lượt Luyện tổng hợp N5.'
   :missed&&result.type==='mixed'?'Hãy chọn một kỹ năng từ kết quả Luyện tổng hợp N5.'
   :missed?'Cần bản chụp câu hỏi và lựa chọn đã lưu đầy đủ của một lượt luyện theo bài N5.'
   :'Chưa có đủ dữ liệu câu hỏi để bắt đầu lại.';
  return <QuizRetryError resultId={result.id} account={account} message={message}/>;
 }
 if(!selected.length)return <QuizRetryError resultId={result.id} account={account} message={skillScore
  ?`Kỹ năng ${skillScore.skill} không có câu sai hoặc bỏ qua để luyện lại.`
  :'Lượt này không có câu sai hoặc bỏ qua để luyện lại.'}/>;

 const {type,lessonId,level,lessonTitle,passage,listening}=result;
 const missedRetryOf=missed?result.id:result.missedRetryOf;
 const retrySkill=skill??parseMixedSkillId(result.retrySkill);
 const deviceOnly=!account&&type==='mixed'&&Boolean(missedRetryOf||retrySkill);
 const scope={type,lessonId,level,
  ...(lessonTitle?{lessonTitle}:{}),...(passage?{passage}:{}),
  ...(isListeningMaterial(listening)?{listening}:{}),
  ...(missedRetryOf?{missedRetryOf}:{}),...(retrySkill?{retrySkill}:{}),
 };
 return <QuizSession key={`${missed?skill??'missed':'retry'}:${result.id}`} prefs={prefs} lessonId={lessonId} fallbackTitle={fallbackTitle} preset={{questions:selected,scope}} onComplete={onComplete} deviceOnly={deviceOnly}/>;
}

function N5MixedQuizSession({prefs,onComplete}:{prefs:Prefs;onComplete:PrepareQuizSubmission}) {
 const resource=useLearningResource(n5MixedPractice,loadN5MixedQuestions);
 if(resource.state.status==='ready')return <QuizSession prefs={prefs} onComplete={onComplete}
  preset={{questions:resource.state.data,scope:{type:'mixed',level:'N5'}}}/>;
 return <>
  <BackLink to="/quiz">Về Kiểm tra</BackLink>
  <Heading eyebrow="KANJI · TỪ VỰNG · NGỮ PHÁP" title={n5MixedTitle}/>
  <LearningResourceStatus resource={resource} label="bộ luyện tổng hợp N5"/>
 </>;
}

function ApiQuizSession({lessonId,prefs,onComplete}:{lessonId:string;prefs:Prefs;onComplete:PrepareQuizSubmission}){
 const lesson=useLearningResource(lessonId,loadLesson);
 const questions=useLearningResource(lessonId,loadQuestions);
 const location=useLocation();
 const lessonState=createLessonNavigationState(getLessonReturnTo(location.state),getApiLessonNavigation(location.state,lessonId));
 let questionStatus=questions;
 if(lesson.state.status==='ready'&&questions.state.status==='ready'){
  const lessonData=lesson.state.data;
  const questionData=questions.state.data;
  if(questionData.every(question=>question.lessonId===lessonData.id&&question.level===lessonData.level
   &&question.skill===lessonData.skill&&question.topic===lessonData.topic)){
   return <QuizSession prefs={prefs} lessonId={lessonId} lesson={lessonData} lessonQuestions={questionData} onComplete={onComplete}/>;
  }
  questionStatus={
   state:{status:'error',error:new LearningApiError('contract',`Thông tin câu hỏi không khớp bài học ${lessonId} trong phản hồi API.`)},
   retry:()=>{lesson.retry();questions.retry()},
  };
 }
 return <>
  <BackLink to={`/learn/${encodeURIComponent(lessonId)}`} state={lessonState}>Về bài học</BackLink>
  <Heading eyebrow="LUYỆN THEO BÀI" title={`Luyện bài ${lessonId}`}/>
  <LearningResourceStatus resource={lesson} label={`bài học ${lessonId}`}/>
  <LearningResourceStatus resource={questionStatus} label={`câu hỏi ${lessonId}`}/>
 </>;
}

function QuizSession({prefs,lessonId,lesson,fallbackTitle,lessonQuestions=[],preset,onComplete,deviceOnly=false}:{prefs:Prefs;lessonId?:string;lesson?:Lesson;fallbackTitle?:string;lessonQuestions?:Question[];preset?:QuizPreset;onComplete:PrepareQuizSubmission;deviceOnly?:boolean}) {
 const navigate=useNavigate();
 const location=useLocation();
 const lessonState=createLessonNavigationState(getLessonReturnTo(location.state),getApiLessonNavigation(location.state,lessonId));
 const [level,setLevel]=useState(prefs.level);
 const [skill,setSkill]=useState('Tất cả');
 const [topic,setTopic]=useState('Tất cả');
 const [size,setSize]=useState('5');
 const [attempt,setAttempt]=useState<QuizAttempt|null>(()=>{
  if(preset)return createQuizAttempt(preset.questions,preset.scope);
  return lesson&&lessonQuestions.length?createQuizAttempt(lessonQuestions,{
   type:'lesson',lessonId:lesson.id,level:lesson.level,lessonTitle:lesson.title,
   ...(lesson.passage?{passage:lesson.passage}:{}),
   ...(lesson.listening?{listening:lesson.listening}:{}),
  }):null;
 });
 const [idx,setIdx]=useState(0);
 const [answers,setAnswers]=useState<(number|null)[]>(()=>attempt?attempt.questions.map(()=>null):[]);
 const [flag,setFlag]=useState<number[]>([]);
 const [confirm,setConfirm]=useState(false);
 const [saveError,setSaveError]=useState<{message:string;retry:boolean}|null>(null);
 const [saving,setSaving]=useState(false);
 const [accountDraft,setAccountDraft]=useState(false);
 const [listOpen,setListOpen]=useState(false);
 const dialogReturnFocus=useRef<HTMLElement|null>(null);
 const questionHeading=useRef<HTMLHeadingElement>(null);
 const focusQuestionOnRender=useRef(false);
 const submitted=useRef(false);
 const draft=useRef<QuizSubmission|null>(null);
 const saveRequest=useRef<AbortController|null>(null);
 const available=questions.filter(q=>(level==='Tất cả'||q.level===level)&&(skill==='Tất cả'||q.skill===skill)&&(topic==='Tất cả'||q.topic===topic));
 const selected=available.slice(0,Number(size));
 const start=(next:QuizAttempt)=>{
  submitted.current=false;
  draft.current=null;
  setAccountDraft(false);
  focusQuestionOnRender.current=false;
  setAttempt(next);
  setIdx(0);
  setAnswers(next.questions.map(()=>null));
  setFlag([]);
  setConfirm(false);
  setListOpen(false);
 };
 const finish=async()=>{
  if(!attempt||submitted.current||saveRequest.current)return;
  const controller=new AbortController();
  saveRequest.current=controller;
  setSaveError(null);
  try {
   const submission=draft.current??onComplete(gradeQuiz(attempt,answers),{deviceOnly});
   if(submission.account){
    draft.current=submission;
    setAccountDraft(true);
    setSaving(true);
   }
   const path=await submission.save(controller.signal);
   if(controller.signal.aborted)return;
   submitted.current=true;
   dialogReturnFocus.current=null;
   setConfirm(false);
   navigate(path,{state:lessonState});
  } catch (error) {
   if(controller.signal.aborted)return;
   const reason=error instanceof Error?error.message:'Vui lòng thử lại.';
   if(draft.current){
    setSaveError({message:`Chưa lưu được kết quả vào tài khoản. ${reason}`,retry:true});
   }else if(error instanceof QuizSessionUnavailable){
    setSaveError({message:`Chưa lưu được kết quả. ${reason}`,retry:true});
   }else{
    setSaveError({message:'Chưa lưu được kết quả trên thiết bị này. Lựa chọn của bạn vẫn còn trong lượt luyện. Hãy thử nộp lại.',retry:false});
   }
  } finally {
   saveRequest.current=null;
   if(!controller.signal.aborted)setSaving(false);
  }
 };
 useLayoutEffect(()=>()=>saveRequest.current?.abort(),[]);
 useEffect(()=>{
  window.scrollTo({top:0});
  document.getElementById('main-content')?.focus({preventScroll:true});
 },[attempt?.id]);
 const focusCurrentQuestion=()=>{
  questionHeading.current?.focus({preventScroll:true});
  questionHeading.current?.scrollIntoView({block:'start'});
 };
 useLayoutEffect(()=>{
  if(!focusQuestionOnRender.current)return;
  focusQuestionOnRender.current=false;
  focusCurrentQuestion();
 },[idx,listOpen]);
 const openConfirm=(opener:HTMLElement)=>{
  dialogReturnFocus.current=opener;
  if(!draft.current)setSaveError(null);
  setConfirm(true);
 };
 const closeConfirm=()=>{
  if(!saveRequest.current)setConfirm(false);
 };
 const goToQuestion=(index:number)=>{
  dialogReturnFocus.current=null;
  focusQuestionOnRender.current=index!==idx||listOpen;
  setListOpen(false);
  setIdx(index);
  if(!focusQuestionOnRender.current)focusCurrentQuestion();
 };

 if(!preset&&lessonId!==undefined&&(!lesson||!lessonQuestions.length))return <EmptyState page title={lesson?'Chưa có câu hỏi mẫu':'Không tìm thấy bài học'}
  action={<ButtonLink to={lesson?`/learn/${lesson.id}`:'/library'} state={lesson?lessonState:undefined}>{lesson?'Về bài học':'Về thư viện'}</ButtonLink>}>
  {lesson?`Bài “${lesson.title}” chưa có câu hỏi luyện tập mẫu.`:'Liên kết luyện tập có ID bài học không hợp lệ.'}</EmptyState>;

 if(!attempt){
  const field=(label:string,value:string,onChange:(value:string)=>void,options:string[])=><label className="grid content-start gap-2 text-sm font-semibold">{label}
   <NativeSelect value={value} onChange={event=>onChange(event.target.value)}>{options.map(option=><NativeSelectOption key={option}>{option}</NativeSelectOption>)}</NativeSelect></label>;
  return <>
   <Heading eyebrow="LUYỆN TẬP CÓ MỤC TIÊU" title="Tạo bài kiểm tra" sub="Chọn cấp độ, kỹ năng và số câu phù hợp với bạn."
    action={<ButtonLink variant="outline" to={`/quiz?practice=${n5MixedPractice}`}>{n5MixedTitle}</ButtonLink>}/>
   <Card data-part="quiz-setup"><CardContent className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
    {field('Cấp độ JLPT',level,setLevel,['N5','N4','Tất cả'])}
    {field('Kỹ năng',skill,setSkill,['Tất cả',...lessonSkills.filter(value=>questions.some(q=>q.skill===value))])}
    {field('Chủ đề / phạm vi',topic,setTopic,['Tất cả',...new Set(questions.map(q=>q.topic))])}
    {field('Số câu hỏi',size,setSize,['5','10','20'])}
    <p className="col-span-full text-muted-foreground">{selected.length?`Phạm vi này có ${selected.length} câu để làm.`:'Chưa có câu hỏi mẫu phù hợp với bộ lọc này.'} Ngân hàng demo hiện có {questions.length} câu hỏi ở cấp độ N5 và N4.</p>
    <Button className="col-span-full sm:justify-self-start" disabled={!selected.length} onClick={()=>start(createQuizAttempt(selected,{type:'custom',level}))}><Play aria-hidden="true"/> Bắt đầu kiểm tra</Button>
   </CardContent></Card>
   <SectionHeading eyebrow="BÀI KIỂM TRA GẦN ĐÂY" title="Lịch sử kết quả"/>
   <QuizHistory results={prefs.quizResults} legacy={prefs.history}/>
  </>;
 }

 const question=attempt.questions[idx];
 const answered=answers.filter(choice=>choice!==null).length;
 const skipped=attempt.questions.length-answered;
 const title=attempt.type==='mixed'?n5MixedQuizTitle(attempt.retrySkill):attempt.type==='lesson'?attempt.lessonTitle??lesson?.title??fallbackTitle??'Luyện theo bài':'Bài kiểm tra tự chọn';
 const category=attempt.missedRetryOf?'LUYỆN LẠI CÂU SAI VÀ BỎ QUA':attempt.type==='lesson'?'LUYỆN THEO BÀI':attempt.type==='mixed'?'KANJI · TỪ VỰNG · NGỮ PHÁP':'BÀI KIỂM TRA';
 return <>
  <QuizTitle eyebrow={<Eyebrow>{category} · {attempt.level}</Eyebrow>} title={title}
   action={<Button variant="outline" onClick={event=>openConfirm(event.currentTarget)}>{accountDraft?'Thử lại':'Nộp bài'}</Button>}/>
  {!confirm&&accountDraft&&saveError&&<p role="alert" className="mb-4 font-semibold text-destructive">{saveError.message}</p>}
  <QuizWorkspace attempt={attempt} index={idx} answers={answers} flagged={flag} topic={question.skill} disabled={accountDraft} heading={questionHeading}
   media={<>{attempt.passage&&<ReadingPassage text={attempt.passage}/>}{attempt.listening&&<ListeningPlayer audioPath={attempt.listening.audioPath}/>}</>}
   listOpen={listOpen} returnFocus={dialogReturnFocus} onListOpen={setListOpen}
   onAnswer={choice=>setAnswers(previous=>previous.map((item,i)=>i===idx?choice:item))}
   onFlag={()=>setFlag(previous=>previous.includes(idx)?previous.filter(i=>i!==idx):[...previous,idx])}
   onSelect={goToQuestion} onFinish={openConfirm}/>
  {confirm&&<ModalDialog title="Nộp bài kiểm tra?" closeLabel="Đóng xác nhận nộp bài" busy={saving} returnFocus={dialogReturnFocus} onClose={closeConfirm}
   description={<><p>Đã trả lời: <b>{answered}/{attempt.questions.length}</b> câu.<br/>Bỏ qua: <b>{skipped}</b> câu chưa trả lời.</p><p>Sau khi nộp, bạn sẽ xem được đáp án và giải thích.</p></>}
   footer={<><Button variant="outline" data-dialog-initial-focus disabled={saving} onClick={closeConfirm}>{accountDraft?'Xem lại bài':'Tiếp tục làm'}</Button><Button disabled={saving} onClick={finish}>{accountDraft||saveError?.retry?'Thử lại':'Nộp bài'}</Button></>}>
   {saveError&&<p role="alert" className="text-destructive">{saveError.message}</p>}
   {saving&&<p role="status">Đang lưu kết quả…</p>}
  </ModalDialog>}
 </>;
}
