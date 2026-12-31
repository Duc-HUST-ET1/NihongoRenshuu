import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { ButtonLink } from '@/components/button-link';
import { EmptyState } from '@/components/page';
import { Skeleton } from '@/components/ui/skeleton';
import { recordSubmission } from './activity';
import { AppShell } from './AppShell';
import { AccountResultPage, AuthPage, DashboardPage, LessonPage, LibraryPage, MockExamPage, OnboardingPages, PageBoundary, preloadPages, ProgressPage, QuizPage, QuizResultPage, ReviewPage, ReviewSession, SettingsPage } from './lazyPages';
import { defaultPrefs, readPrefs, type Prefs } from './prefs';
import { accountAttemptPath, isAccountQuizAttempt, ProgressSessionError, QuizSessionUnavailable, saveProgressAttempt, type PrepareQuizSubmission } from './progressApi';
import type { QuizResult } from './quiz';
import { persistQuizResult, QUIZ_PREFS_KEY } from './quizStorage';
import { removeFromReview } from './review';
import { dayKey, dueLessons, rateReview } from './schedule';
import { keepSchedules, type StudySettings } from './study';
import { StudySyncNotice } from './StudySync';
import { useAccountStudy } from './useAccountStudy';
import { useTheme } from './useTheme';
import { useAuthSession, type AuthSession } from './useAuthSession';

export default function App(){
 const [device,setDevice]=useState<Prefs>(readPrefs);
 const {pathname}=useLocation();
 const theme=useTheme();
 const session=useAuthSession();
 const updateDevice=(next:Partial<Prefs>|((p:Prefs)=>Partial<Prefs>))=>setDevice(p=>{const n={...p,...(typeof next==='function'?next(p):next)};localStorage.setItem(QUIZ_PREFS_KEY,JSON.stringify(n));return n});
 const study=useAccountStudy(session,device,defaultPrefs.name,()=>updateDevice({learned:[],review:[],schedule:{}}));
 const auth:AuthSession={...session,logout:async()=>{await study.flush();await session.logout()}};
 // Signed in, learned lessons, reviews and settings are the account's. Results saved on this device stay the device's.
 const prefs:Prefs=study.view?{...device,...study.view}:device;
 // Another tab may have moved the guest lists to an account; writing this tab's old copy would bring them back.
 useEffect(()=>{const onStorage=(event:StorageEvent)=>{if(event.key===QUIZ_PREFS_KEY||event.key===null)setDevice(readPrefs())};window.addEventListener('storage',onStorage);return()=>window.removeEventListener('storage',onStorage)},[]);
 const currentAuth=useRef(auth);
 useLayoutEffect(()=>{currentAuth.current=auth},[auth]);
 useEffect(preloadPages,[]);
 const {accountId}=study;
 const update=(settings:Partial<StudySettings>)=>accountId?study.change(accountId,()=>({settings})):updateDevice(settings);
 const markLearned=(id:string)=>accountId?study.change(accountId,view=>view.learned.includes(id)?{}:{learned:{[id]:true}}):updateDevice(p=>({learned:[...new Set([...p.learned,id])]}));
 const removeOnDevice=(ids:string[])=>updateDevice(p=>{const review=removeFromReview(p.review,ids);return {review,schedule:keepSchedules(p.schedule,review)}});
 const toggleReview=(id:string)=>accountId?study.change(accountId,view=>({review:{[id]:!view.review.includes(id)}})):device.review.includes(id)?removeOnDevice([id]):updateDevice(p=>({review:[...p.review,id]}));
 const removeReview=(ids:string[])=>accountId?study.change(accountId,()=>({review:Object.fromEntries(ids.map(id=>[id,false]))})):removeOnDevice(ids);
 // Remembering a lesson also marks it as learned, and moves its next review further away.
 const rateLesson=(id:string,remembered:boolean)=>{
  const today=dayKey(new Date());
  if(remembered)markLearned(id);
  if(accountId)study.change(accountId,view=>view.review.includes(id)?{schedule:{[id]:rateReview(view.schedule[id],remembered,today)}}:{});
  else updateDevice(p=>p.review.includes(id)?{schedule:{...p.schedule,[id]:rateReview(p.schedule[id],remembered,today)}}:{});
 };
 const dueCount=dueLessons(prefs.review,prefs.schedule,dayKey(new Date())).length;
 const saveQuizResult=(result:QuizResult)=>{
  const saved=persistQuizResult(localStorage,device,result);
  setDevice(saved.prefs);
  return saved.result;
 };
 const prepareQuizSubmission:PrepareQuizSubmission=(result,options)=>{
  const pinnedAccountId=options&&'accountId' in options?options.accountId:undefined;
  const deviceOnly=options&&'deviceOnly' in options&&options.deviceOnly;
  if(pinnedAccountId!==undefined||(!deviceOnly&&isAccountQuizAttempt(result))){
   if(!isAccountQuizAttempt(result))throw new Error('Lượt này chưa hỗ trợ lưu vào tài khoản.');
   const {session,pending,retrySession}=currentAuth.current;
   if(pending||session.status==='checking')throw new QuizSessionUnavailable('Đang kiểm tra phiên đăng nhập. Hãy thử nộp lại sau khi kiểm tra xong.');
   if(session.status==='error'){
    retrySession();
    throw new QuizSessionUnavailable(session.message);
   }
   const accountId=pinnedAccountId??session.user?.id;
   if(accountId)return {account:true,save:async signal=>{
    const requireSameAccount=()=>{
     const {session,pending}=currentAuth.current;
     if(pending||session.status!=='ready'||session.user?.id!==accountId){
      throw new Error('Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại bằng tài khoản đã nộp lượt này.');
     }
    };
    requireSameAccount();
    const saved=await saveProgressAttempt(result,accountId,signal).catch(error=>{
     if(pinnedAccountId&&error instanceof ProgressSessionError)currentAuth.current.retrySession();
     throw error;
    });
    recordSubmission(localStorage,result);
    requireSameAccount();
    return accountAttemptPath(saved.id);
   }};
  }
  return {account:false,save:()=>{
   const {id}=saveQuizResult(result);
   recordSubmission(localStorage,result);
   return `/quiz/results/${encodeURIComponent(id)}`;
  }};
 };
 return <AppShell profile={prefs} dueCount={dueCount} onLevel={level=>update({level})} notice={<StudySyncNotice study={study}/>}>
  <PageBoundary path={pathname}><Suspense fallback={<PageLoading/>}><Routes>
   <Route path="/" element={<DashboardPage prefs={prefs} dueCount={dueCount} toggleReview={toggleReview}/>}/>
   <Route path="/library" element={<LibraryPage prefs={prefs} toggleReview={toggleReview}/>}/>
   <Route path="/learn/:id" element={<LessonPage prefs={prefs} toggleReview={toggleReview} markLearned={markLearned}/>}/>
   <Route path="/review" element={<ReviewPage prefs={prefs} toggleReview={toggleReview} removeReview={removeReview}/>}/>
   <Route path="/review/session" element={<ReviewSession prefs={prefs} onRate={rateLesson}/>}/>
   <Route path="/quiz" element={<QuizPage prefs={prefs} auth={auth} onComplete={prepareQuizSubmission}/>}/>
   <Route path="/quiz/results/:resultId" element={<QuizResultPage results={prefs.quizResults}/>}/>
   <Route path="/mock" element={<MockExamPage results={prefs.quizResults} targetLevel={prefs.level} auth={auth} onComplete={prepareQuizSubmission}/>}/>
   <Route path="/progress" element={<ProgressPage prefs={prefs} dueCount={dueCount} auth={auth}/>}/>
   <Route path="/progress/attempts/:resultId" element={<AccountResultPage auth={auth}/>}/>
   <Route path="/settings" element={<SettingsPage theme={theme} prefs={prefs} update={update} auth={auth} study={study}/>}/>
   <Route path="/auth" element={<AuthPage auth={auth} onboarded={prefs.onboarded}/>}/>
   <Route path="/welcome" element={<OnboardingPages prefs={prefs} update={update}/>}/>
   <Route path="/onboarding/:step" element={<OnboardingPages prefs={prefs} update={update}/>}/>
   <Route path="*" element={<EmptyState page title="Không tìm thấy trang" action={<ButtonLink to="/">Về tổng quan</ButtonLink>}>Liên kết này không có trong Kotoba.</EmptyState>}/>
  </Routes></Suspense></PageBoundary>
 </AppShell>;
}

const PageLoading=()=><div data-part="page-loading" className="grid gap-4"><p role="status" className="sr-only">Đang mở trang…</p>
 <Skeleton className="h-9 w-2/5"/><Skeleton className="h-5 w-3/5"/><Skeleton className="mt-4 h-60"/></div>;
