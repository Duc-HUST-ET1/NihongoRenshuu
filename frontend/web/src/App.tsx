import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams, type NavigateFunction } from 'react-router-dom';
import { BookOpen, Bookmark, ChartNoAxesColumn, ChevronRight, CircleHelp, Headphones, Home, Languages, Library, Menu, Search, Settings, Sparkles, Target, X, GraduationCap, Check, FileText, Play, RotateCcw, Flag } from 'lucide-react';
import { lessonSkills, questions, questionsForLesson, sampleLessons, type Lesson, type Question } from './data';
import { createQuizAttempt, gradeQuiz, missedQuizQuestions, mixedSkillScores, n5MixedQuizTitle, n5MixedTitle, parseMixedSkillId, quizReview, type QuizAttempt, type QuizResult, type QuizScope } from './quiz';
import { QuizHistory, QuizResultPage } from './QuizResults';
import { ModalDialog } from './ModalDialog';
import { QuizQuestionMap } from './QuizQuestionMap';
import { ReadingPassage } from './ReadingPassage';
import { ListeningPlayer } from './ListeningPlayer';
import { ListeningTranscript } from './ListeningTranscript';
import { isListeningMaterial } from './listening';
import { MockExamPage } from './MockExam';
import { persistQuizResult, QUIZ_PREFS_KEY } from './quizStorage';
import { readLibraryFilters, updateLibraryFilters, resetLibraryFilters } from './libraryFilters';
import { createLessonNavigationState, getApiLessonNavigation, getLessonReturnTo } from './lessonNavigation';
import { isApiLessonId, LearningApiError, loadLesson, loadN5MixedQuestions, loadQuestions, n5MixedPractice, type LessonSummary } from './learningApi';
import { LearningResourceStatus, useLearningResource } from './LearningResource';
import { AuthAccount, AuthPage } from './AuthPage';
import { useAuthSession, type AuthSession } from './useAuthSession';
import { useAccountStudy, type AccountStudy } from './useAccountStudy';
import { STUDY_KEY, type StudySettings, type StudyView } from './study';
import { StudySyncNotice, StudySyncStatus } from './StudySync';
import { AccountAttempt, AccountProgress, AccountResultPage, RequireProgressAccount } from './AccountProgress';
import { accountAttemptPath, isAccountQuizAttempt, ProgressSessionError, saveProgressAttempt, type PrepareQuizSubmission, type QuizSubmission } from './progressApi';
import { ACTIVITY_KEY, countQuizzesOn, DAILY_QUIZ_OPTIONS, readActivity, recordSubmission } from './activity';
import { removeFromReview, reviewSessionPath, reviewSessionPool, sortReviewItems, type ReviewSort } from './review';
import { Heading } from './Heading';
import { CatalogStatus, loadFullLesson, useCatalogLessons, useLessonCatalog } from './lessonCatalog';
import { ReviewQuiz } from './ReviewQuiz';
import './styles/dashboard.css';

type Prefs=StudyView&{history:number[];quizResults:QuizResult[]};
const KEY=QUIZ_PREFS_KEY;
class QuizSessionUnavailable extends Error {}
const defaultPrefs:Prefs={level:'N5',dailyQuizzes:2,furigana:false,name:'Minh Anh',onboarded:false,review:[],learned:[],history:[],quizResults:[]};
function getPrefs():Prefs{try{return {...defaultPrefs,...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch{return {...defaultPrefs}}}
export default function App(){const [device,setDevice]=useState<Prefs>(getPrefs);const [collapsed,setCollapsed]=useState(()=>window.matchMedia('(min-width: 761px) and (max-width: 1024px)').matches);const [more,setMore]=useState(false);const navigate=useNavigate();const location=useLocation();
 const session=useAuthSession();
 const updateDevice=(next:Partial<Prefs>|((p:Prefs)=>Partial<Prefs>))=>setDevice(p=>{const n={...p,...(typeof next==='function'?next(p):next)};localStorage.setItem(KEY,JSON.stringify(n));return n});
 const study=useAccountStudy(session,device,defaultPrefs.name,()=>updateDevice({learned:[],review:[]}));
 const auth:AuthSession={...session,logout:async()=>{await study.flush();await session.logout()}};
 // Signed in, learned lessons, reviews and settings are the account's. Results saved on this device stay the device's.
 const prefs:Prefs=study.view?{...device,...study.view}:device;
 // Another tab may have moved the guest lists to an account; writing this tab's old copy would bring them back.
 useEffect(()=>{const onStorage=(event:StorageEvent)=>{if(event.key===KEY||event.key===null)setDevice(getPrefs())};window.addEventListener('storage',onStorage);return()=>window.removeEventListener('storage',onStorage)},[]);
 const currentAuth=useRef(auth);
 useLayoutEffect(()=>{currentAuth.current=auth},[auth]);
 const routeNames:Record<string,string>={'/':'Tổng quan','/library':'Thư viện học tập','/review':'Danh sách ôn tập','/review/session':'Phiên ôn tập','/quiz':'Kiểm tra','/mock':'Thi thử JLPT','/progress':'Tiến độ học tập','/settings':'Cài đặt','/auth':'Tài khoản','/welcome':'Bắt đầu hành trình','/onboarding/level':'Chọn cấp độ','/onboarding/goal':'Mục tiêu học tập','/onboarding/done':'Lộ trình sẵn sàng'};
 const currentRoute=location.pathname.startsWith('/quiz/results/')||location.pathname.startsWith('/progress/attempts/')?'Kết quả luyện tập':location.pathname.startsWith('/learn/')?'Bài học':routeNames[location.pathname]??'Không gian học tập';
 useEffect(()=>{const main=document.getElementById('main-content');main?.focus({preventScroll:true});setMore(false)},[location.pathname]);
 useEffect(()=>{if(!more)return;const onKeyDown=(event:KeyboardEvent)=>{if(event.key==='Escape')setMore(false)};window.addEventListener('keydown',onKeyDown);return()=>window.removeEventListener('keydown',onKeyDown)},[more]);
 const {accountId}=study;
 const update=(settings:Partial<StudySettings>)=>accountId?study.change(accountId,()=>({settings})):updateDevice(settings);
 const markLearned=(id:string)=>accountId?study.change(accountId,view=>view.learned.includes(id)?{}:{learned:{[id]:true}}):updateDevice(p=>({learned:[...new Set([...p.learned,id])]}));
 const toggleReview=(id:string)=>accountId?study.change(accountId,view=>({review:{[id]:!view.review.includes(id)}})):updateDevice(p=>({review:p.review.includes(id)?p.review.filter(x=>x!==id):[...p.review,id]}));
 const removeReview=(ids:string[])=>accountId?study.change(accountId,()=>({review:Object.fromEntries(ids.map(id=>[id,false]))})):updateDevice(p=>({review:removeFromReview(p.review,ids)}));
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
 return <div className="app-shell"><a className="skip-link" href="#main-content">Bỏ qua điều hướng</a><aside className={`sidebar ${collapsed?'collapsed':''}`}><button className="brand" onClick={()=>navigate('/')} aria-label="Kotoba — về tổng quan"><span className="brand-mark" aria-hidden="true">言</span>{!collapsed&&<span>KOTOBA<small>日本語を学ぼう</small></span>}</button><div className="side-caption">HỌC TẬP</div><nav aria-label="Điều hướng chính">{[[Home,'Tổng quan','/'],[Library,'Thư viện','/library'],[Bookmark,'Ôn tập','/review'],[Target,'Kiểm tra','/quiz'],[GraduationCap,'Thi thử JLPT','/mock'],[ChartNoAxesColumn,'Tiến độ','/progress']].map(([Icon,label,path])=><NavLink key={String(path)} to={String(path)} end={path==='/'} className={({isActive})=>`nav-link ${isActive?'selected':''}`} title={String(label)} aria-label={collapsed?String(label):undefined}><Icon size={18} aria-hidden="true"/>{!collapsed&&<span>{String(label)}</span>}</NavLink>)}</nav><div className="side-bottom"><NavLink to="/settings" className="nav-link"><Settings size={18} aria-hidden="true"/>{!collapsed&&<span>Cài đặt</span>}{collapsed&&<span className="sr-only">Cài đặt</span>}</NavLink>{!collapsed&&<div className="sidebar-note"><Sparkles size={15} aria-hidden="true"/><b>Học một chút mỗi ngày</b><p>Kiên trì sẽ tạo nên khác biệt.</p></div>}<button className="profile" onClick={()=>navigate('/settings')} aria-label={`Hồ sơ ${prefs.name}, cấp độ ${prefs.level}`}><span className="avatar" aria-hidden="true">{prefs.name.slice(0,1)}</span>{!collapsed&&<span><b>{prefs.name}</b><small>Mục tiêu {prefs.level}</small></span>}</button></div><button className="collapse-btn" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed?'Mở rộng điều hướng':'Thu gọn điều hướng'} aria-expanded={!collapsed}><Menu size={17}/></button></aside>
 <main className="main-area"><header className="topbar"><button className="mobile-brand" onClick={()=>navigate('/')} aria-label="Kotoba — về tổng quan"><span className="brand-mark" aria-hidden="true">言</span>KOTOBA</button><div className="crumb"><span>Không gian học tập</span><ChevronRight size={14} aria-hidden="true"/><b>{currentRoute}</b></div><div className="top-actions"><button className="icon-button" aria-label="Tìm bài học" onClick={()=>navigate('/library')}><Search size={18} aria-hidden="true"/></button><label className="target-level-control">Mục tiêu JLPT<select value={prefs.level} onChange={e=>update({level:e.target.value})}>{['N5','N4','N3','N2','N1'].map(x=><option key={x}>{x}</option>)}</select></label><button className="avatar" aria-label={`Cài đặt hồ sơ, ${prefs.name}`} onClick={()=>navigate('/settings')}>{prefs.name.slice(0,1)}</button></div></header><StudySyncNotice study={study}/><div className="page-container" id="main-content" tabIndex={-1}><Routes>
 <Route path="/" element={<Dashboard prefs={prefs} navigate={navigate} toggleReview={toggleReview} />} />
 <Route path="/library" element={<LibraryPage prefs={prefs} toggleReview={toggleReview} />} />
 <Route path="/learn/:id" element={<LessonPage prefs={prefs} toggleReview={toggleReview} markLearned={markLearned}/>} />
 <Route path="/review" element={<ReviewPage prefs={prefs} toggleReview={toggleReview} removeReview={removeReview} navigate={navigate}/>} />
 <Route path="/review/session" element={<ReviewSession prefs={prefs} markLearned={markLearned} />} />
 <Route path="/quiz" element={<QuizPage prefs={prefs} auth={auth} onComplete={prepareQuizSubmission}/>} />
 <Route path="/quiz/results/:resultId" element={<QuizResultPage results={prefs.quizResults}/>} />
 <Route path="/mock" element={<MockExamPage results={prefs.quizResults} targetLevel={prefs.level} auth={auth} onComplete={prepareQuizSubmission}/>} />
 <Route path="/progress" element={<ProgressPage prefs={prefs} auth={auth}/>} />
 <Route path="/progress/attempts/:resultId" element={<AccountResultPage auth={auth}/>} />
 <Route path="/settings" element={<SettingsPage prefs={prefs} update={update} auth={auth} study={study}/>} />
 <Route path="/auth" element={<AuthPage auth={auth} onboarded={prefs.onboarded}/>} />
 <Route path="/welcome" element={<WelcomePage navigate={navigate}/>} />
 <Route path="/onboarding/level" element={<LevelPage prefs={prefs} update={update} navigate={navigate}/>} />
 <Route path="/onboarding/goal" element={<GoalPage prefs={prefs} update={update} navigate={navigate}/>} />
 <Route path="/onboarding/done" element={<DonePage prefs={prefs} update={update} navigate={navigate}/>} />
 </Routes></div><nav className="mobile-nav" aria-label="Điều hướng di động">{[[Home,'/', 'Học'],[Library,'/library','Thư viện'],[Bookmark,'/review','Ôn tập'],[ChartNoAxesColumn,'/progress','Tiến độ']].map(([I,p,l])=><NavLink key={String(p)} to={String(p)} end={p==='/'}><I size={19} aria-hidden="true"/><small>{String(l)}</small></NavLink>)}<button onClick={()=>setMore(!more)} aria-expanded={more} aria-controls="more-menu"><Menu size={19} aria-hidden="true"/><small>Thêm</small></button></nav>{more&&<div className="more-menu" id="more-menu" role="menu"><button role="menuitem" onClick={()=>navigate('/quiz')}>Kiểm tra nhanh</button><button role="menuitem" onClick={()=>navigate('/mock')}>Thi thử JLPT</button><button role="menuitem" onClick={()=>navigate('/settings')}>Cài đặt</button></div>}</main></div>}

function Dashboard({prefs,navigate,toggleReview}:{prefs:Prefs;navigate:NavigateFunction;toggleReview:(id:string)=>void}) {
 const location=useLocation();
 const catalog=useLessonCatalog();
 // Wait for both services, or the suggested lesson could change while it is being read.
 const loading=prefs.level==='N5'&&catalog.loading;
 const missing=prefs.level==='N5'&&!catalog.complete;
 const currentLessons=loading?[]:catalog.lessons.filter(lesson=>lesson.level===prefs.level);
 const unlearnedLessons=currentLessons.filter(lesson=>!prefs.learned.includes(lesson.id));
 const featured=unlearnedLessons[0];
 const nextLessons=unlearnedLessons.slice(1,3);
 const allLearned=!missing&&currentLessons.length>0&&!unlearnedLessons.length;
 const goal=prefs.dailyQuizzes;
 const doneToday=countQuizzesOn(new Date(),prefs.quizResults,readActivity(localStorage));
 const goalProgress=goal>0?Math.min(100,Math.round(doneToday/goal*100)):0;
 const skillItems=[
  {label:lessonSkills[0],icon:Languages,description:'Kanji và cách đọc'},
  {label:lessonSkills[1],icon:BookOpen,description:'Từ vựng theo chủ đề'},
  {label:lessonSkills[2],icon:Sparkles,description:'Mẫu câu thực tế'},
  {label:lessonSkills[3],icon:Headphones,description:'Nghe hội thoại'},
  {label:lessonSkills[4],icon:FileText,description:'Đọc đoạn văn ngắn'}
 ];
 return <div className="dashboard-page">
  <header className="dashboard-heading">
   <div><span className="eyebrow">SỔ TAY HỌC TẬP · {prefs.level}</span><h1>Học tiếng Nhật, từng chút một.</h1><p>Chào {prefs.name}. Đây là nhịp học hôm nay của bạn.</p></div>
  </header>
  <div className="dashboard-spread">
   <section className="study-feature" aria-labelledby="today-lesson-title">
    {featured?<><div className="study-feature-top"><span>01 — BÀI HỌC GỢI Ý</span><span>{featured.level} / {featured.skill}</span></div>
     <div className="study-feature-content">
      <div className="study-character"><span className={featured.japanese.length>6?'is-sentence':undefined} lang="ja">{featured.japanese}</span><small lang="ja">{featured.reading}</small></div>
      <div className="study-feature-copy"><span className="eyebrow">{featured.skill.toUpperCase()} · {featured.topic}</span><h2 id="today-lesson-title">{featured.title}</h2><p className="study-meaning">{featured.meaning}</p><FeaturedDetail key={featured.id} lessonId={featured.id}/>
       <div className="study-actions"><button className="button primary" onClick={()=>navigate(`/learn/${featured.id}`,{state:createLessonNavigationState(location)})}>Mở bài học <ChevronRight size={16} aria-hidden="true"/></button><button className={`save-button ${prefs.review.includes(featured.id)?'is-saved':''}`} onClick={()=>toggleReview(featured.id)} aria-label={prefs.review.includes(featured.id)?'Bỏ lưu bài học':'Lưu bài học để ôn tập'} aria-pressed={prefs.review.includes(featured.id)}><Bookmark size={18} aria-hidden="true"/></button></div>
      </div>
     </div>
    </>:missing?<div className="study-empty"><span className="eyebrow">{prefs.level} · BÀI HỌC GỢI Ý</span><h2 id="today-lesson-title">{loading?'Đang tải bài học…':'Chưa tải được danh sách bài học'}</h2><p role="status">{loading?'Danh sách bài N5 sẽ hiện ngay sau đây.':'Các phần khác vẫn dùng được. Thử tải lại ở mục Bài học tiếp theo.'}</p></div>:allLearned?<div className="study-empty"><span className="eyebrow">{prefs.level} · ĐÃ HOÀN THÀNH BÀI MẪU</span><h2 id="today-lesson-title">Bạn đã học hết bài mẫu ở cấp độ này!</h2><p>Ôn lại những điều đã học để ghi nhớ lâu hơn.</p><button className="button outline" onClick={()=>navigate('/review')}>Đến góc ôn tập <ChevronRight size={16} aria-hidden="true"/></button></div>:<div className="study-empty"><span className="eyebrow">{prefs.level} · NỘI DUNG ĐANG ĐƯỢC CHUẨN BỊ</span><h2 id="today-lesson-title">Bài học mẫu sẽ sớm có mặt.</h2><p>Thư viện hiện có nội dung minh họa ở N5 và N4.</p><button className="button outline" onClick={()=>navigate('/library')}>Mở thư viện <ChevronRight size={16} aria-hidden="true"/></button></div>}
   </section>
   <aside className="study-ledger" aria-label="Tổng quan học hôm nay">
    <section className="goal-entry"><span className="eyebrow">MỤC TIÊU HÔM NAY</span><p className="goal-total"><strong>{doneToday}</strong><span> / {goal} lượt quiz</span></p><div className="goal-track" role="progressbar" aria-label="Tiến độ mục tiêu hôm nay" aria-valuemin={0} aria-valuemax={100} aria-valuenow={goalProgress}><span style={{width:`${goalProgress}%`}}/></div><p className="goal-caption">{doneToday>=goal?'Bạn đã hoàn thành mục tiêu hôm nay.':`Còn ${goal-doneToday} lượt quiz để đạt mục tiêu.`}</p></section>
    <dl className="ledger-facts"><div><dt>Bài đã học</dt><dd>{prefs.learned.length}<small> bài</small></dd></div><div><dt>Đang chờ ôn tập</dt><dd>{prefs.review.length}<small> mục</small></dd></div></dl>
    <button className="ledger-link" onClick={()=>navigate('/review')}>Mở danh sách ôn tập <ChevronRight size={15} aria-hidden="true"/></button>
   </aside>
  </div>
  <section className="skill-section" aria-labelledby="skill-heading"><div className="editorial-section-heading"><div><span className="eyebrow">CHỌN MỘT HƯỚNG ĐI</span><h2 id="skill-heading">Luyện theo kỹ năng</h2></div><button className="text-link" onClick={()=>navigate('/library')}>Toàn bộ thư viện <ChevronRight size={15} aria-hidden="true"/></button></div>
   <nav className="skill-index" aria-label="Chọn kỹ năng luyện tập">{skillItems.map(({label,icon:Icon,description},index)=><button key={label} onClick={()=>navigate(`/library?skill=${encodeURIComponent(label)}`)}><span className="skill-index-number">0{index+1}</span><Icon size={18} aria-hidden="true"/><span className="skill-index-copy"><b>{label}</b><small>{description}</small></span><ChevronRight size={16} aria-hidden="true"/></button>)}</nav>
  </section>
  <section className="next-section" aria-labelledby="next-heading"><div className="editorial-section-heading"><div><span className="eyebrow">TRONG LỘ TRÌNH {prefs.level}</span><h2 id="next-heading">Bài học tiếp theo</h2></div></div>
   {nextLessons.length?<div className="next-lesson-list">{nextLessons.map((lesson,index)=><article className="next-lesson" key={lesson.id}><span className="next-lesson-number">0{index+2}</span><span className={`next-lesson-japanese ${lesson.japanese.length>6?'is-sentence':''}`} lang="ja">{lesson.japanese}</span><div className="next-lesson-copy"><span className="eyebrow">{lesson.skill} · {lesson.level}</span><h3>{lesson.title}</h3><p>{lesson.meaning}</p></div><div className="next-lesson-actions"><button className="text-link" onClick={()=>navigate(`/learn/${lesson.id}`,{state:createLessonNavigationState(location)})}>Mở bài <ChevronRight size={15} aria-hidden="true"/></button><button className={`save-button ${prefs.review.includes(lesson.id)?'is-saved':''}`} onClick={()=>toggleReview(lesson.id)} aria-label={prefs.review.includes(lesson.id)?`Bỏ lưu ${lesson.title}`:`Lưu ${lesson.title} để ôn tập`} aria-pressed={prefs.review.includes(lesson.id)}><Bookmark size={17} aria-hidden="true"/></button></div></article>)}</div>:!missing&&<p className="next-empty">{allLearned?'Bạn đã hoàn thành toàn bộ bài mẫu ở cấp độ này.':'Chưa có bài chưa học khác trong lộ trình.'} <button className="text-link" onClick={()=>navigate(allLearned?'/review':'/library')}>{allLearned?'Đến góc ôn tập':'Xem thư viện'}</button></p>}
   {missing&&<CatalogStatus/>}
  </section>
  <p className="dashboard-note"><CircleHelp size={15} aria-hidden="true"/> Nội dung và kết quả luyện tập là dữ liệu mẫu phục vụ trải nghiệm prototype.</p>
 </div>;
}
function FeaturedDetail({lessonId}:{lessonId:string}){
 const {state}=useLearningResource(lessonId,loadFullLesson);
 return <p className="study-detail">{state.status==='ready'?state.data.detail:'\u00a0'}</p>;
}
function hasLessonPractice(questionCount:number){
 return questionCount>0;
}

function LessonCard({lesson,saved,onOpen,onSave,compact=false}:{lesson:LessonSummary;saved:boolean;onOpen:()=>void;onSave:()=>void;compact?:boolean}) {
 const preview=lesson.skill==='Ngữ pháp'?lesson.title:lesson.japanese;
 const saveLabel=saved?`Bỏ lưu bài ${lesson.title} khỏi danh sách ôn tập`:`Lưu bài ${lesson.title} để ôn tập`;
 return <article className={`lesson-card ${compact?'compact':''}`}>
  <div className="lesson-meta">
   <span className="pill">{lesson.skill}</span>
   {hasLessonPractice(lesson.questionCount)&&<span className="pill lesson-practice-label">Có bài luyện</span>}
   <span className="lesson-level">{lesson.level}</span>
  </div>
  <div className={`lesson-jp ${lesson.skill==='Ngữ pháp'||lesson.skill==='Nghe hiểu'||lesson.skill==='Đọc hiểu'?'lesson-jp-sentence':''}`} lang="ja"><span className="lesson-jp-preview">{preview}</span></div>
  <h3>{lesson.title}</h3><p>{lesson.meaning}</p>
  <div className="lesson-card-bottom">
   <button className="text-link" onClick={onOpen} aria-label={`Bắt đầu bài ${lesson.title}`}>Bắt đầu <ChevronRight size={16} aria-hidden="true"/></button>
   <button className={`save-button ${saved?'is-saved':''}`} onClick={onSave} aria-label={saveLabel} aria-pressed={saved} title={saved?'Đã lưu · Bỏ lưu bài học':'Lưu bài học để ôn tập'}><Bookmark size={18} fill={saved?'currentColor':'none'} aria-hidden="true"/></button>
  </div>
 </article>;
}

function LibraryPage({prefs,toggleReview}:{prefs:Prefs;toggleReview:(id:string)=>void}) {
 const navigate=useNavigate();
 const location=useLocation();
 const [searchParams,setSearchParams]=useSearchParams();
 const {lessons:libraryLessons,learning:{state:learningState},listening:{state:listeningState}}=useLessonCatalog();
 const topics=new Set(libraryLessons.map(lesson=>lesson.topic));
 const requestedTopic=searchParams.get('topic');
 if((learningState.status!=='ready'||listeningState.status!=='ready')&&requestedTopic&&requestedTopic!=='Tất cả')topics.add(requestedTopic);
 const {level,skill,topic,status,query,practice}=readLibraryFilters(searchParams,prefs.level,[...topics]);
 const showCatalogStatus=level==='N5'||level==='Tất cả';
 const showLearningStatus=showCatalogStatus&&learningState.status!=='ready';
 const showListeningStatus=showCatalogStatus&&(skill==='Tất cả'||skill==='Nghe hiểu')&&listeningState.status!=='ready';
 const [extraOpen,setExtraOpen]=useState(()=>window.matchMedia('(min-width: 761px)').matches);
 const searchInput=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  const desktop=window.matchMedia('(min-width: 761px)');
  const onChange=()=>setExtraOpen(desktop.matches);
  desktop.addEventListener('change',onChange);
  return()=>desktop.removeEventListener('change',onChange);
 },[]);
 const setFilter=(key:'q'|'level'|'skill'|'topic'|'status'|'practice',value:string)=>{
  // A second input can arrive after navigation updates the URL but before React renders it.
  setSearchParams(updateLibraryFilters(new URLSearchParams(window.location.search),{[key]:value}),{replace:true});
 };
 const resetFilters=(allLevels=false)=>{
  setSearchParams(resetLibraryFilters(new URLSearchParams(window.location.search),allLevels),{replace:true});
  setExtraOpen(window.matchMedia('(min-width: 761px)').matches);
 };
 const normalize=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('vi').trim();
 const search=normalize(query);
 const filtered=libraryLessons.filter(lesson=>(level==='Tất cả'||lesson.level===level)
  &&(skill==='Tất cả'||lesson.skill===skill)&&(topic==='Tất cả'||lesson.topic===topic)
  &&(status==='Tất cả'||(status==='Đã học'?prefs.learned.includes(lesson.id):!prefs.learned.includes(lesson.id)))
  &&(!practice||hasLessonPractice(lesson.questionCount))
  &&normalize([lesson.title,lesson.topic,lesson.japanese,lesson.reading,lesson.meaning].join(' ')).includes(search));
 const activeExtra=Number(topic!=='Tất cả')+Number(status!=='Tất cả');
 const context=[skill!=='Tất cả'?`Kỹ năng: ${skill}`:'',topic!=='Tất cả'?`Chủ đề: ${topic}`:'',status!=='Tất cả'?`Trạng thái: ${status}`:'',search?`Tìm: “${query.trim()}”`:''].filter(Boolean).join(' · ');
 return <div className="library-page">
  <Heading eyebrow="THƯ VIỆN HỌC TẬP" title="Học theo cách của bạn" sub="Chọn nội dung phù hợp với mục tiêu hôm nay."/>
  <section className="filter-panel library-filters" aria-label="Lọc bài học">
   <div className="library-main-filters">
    <label className="library-search" htmlFor="library-search">Tìm bài học<span className="search-field"><Search size={18} aria-hidden="true"/><input id="library-search" ref={searchInput} type="search" placeholder="Tiêu đề, chữ Nhật, cách đọc…" value={query} onChange={e=>setFilter('q',e.target.value)}/></span></label>
    <label htmlFor="library-level">Cấp độ bài học<select id="library-level" value={level} onChange={e=>setFilter('level',e.target.value)}><option>Tất cả</option>{['N5','N4','N3','N2','N1'].map(value=><option key={value}>{value}</option>)}</select></label>
    <label htmlFor="library-skill">Kỹ năng<select id="library-skill" value={skill} onChange={e=>setFilter('skill',e.target.value)}><option>Tất cả</option>{lessonSkills.map(value=><option key={value}>{value}</option>)}</select></label>
   </div>
   <div className="library-extra-filters" id="library-extra-filters" hidden={!extraOpen}>
    <label htmlFor="library-topic">Chủ đề<select id="library-topic" value={topic} onChange={e=>setFilter('topic',e.target.value)}><option>Tất cả</option>{[...topics].map(value=><option key={value}>{value}</option>)}</select></label>
    <label htmlFor="library-status">Trạng thái<select id="library-status" value={status} onChange={e=>setFilter('status',e.target.value)}><option>Tất cả</option><option>Đã học</option><option>Chưa học</option></select></label>
   </div>
   <div className="library-filter-actions">
    <label className="library-practice-filter"><input type="checkbox" checked={practice} onChange={e=>setFilter('practice',e.target.checked?'1':'')}/>Có bài luyện</label>
    <button className="library-filter-toggle text-link" aria-expanded={extraOpen} aria-controls="library-extra-filters" onClick={()=>setExtraOpen(!extraOpen)}>{extraOpen?'Thu gọn bộ lọc':'Chủ đề & trạng thái'}{activeExtra>0?` (${activeExtra} đang lọc)`:''}<ChevronRight size={16} aria-hidden="true"/></button>
   </div>
  </section>
  <div className="library-results-toolbar">
   <p className="result-count" role="status">{filtered.length} bài {level==='Tất cả'?'ở tất cả cấp độ':level}{context&&<span>{context}</span>}</p>
   <button className="text-link library-reset" onClick={()=>resetFilters()}>Xóa bộ lọc</button>
  </div>
  <CatalogStatus learning={showLearningStatus} listening={showListeningStatus}/>
  {filtered.length?<div className="library-grid">{filtered.map(lesson=><LessonCard key={lesson.id} lesson={lesson} saved={prefs.review.includes(lesson.id)}
   onOpen={()=>navigate(`/learn/${encodeURIComponent(lesson.id)}`,{state:createLessonNavigationState(location,lesson.source==='api'?lesson:undefined)})}
   onSave={()=>toggleReview(lesson.id)}/>)}</div>
   :!showLearningStatus&&!showListeningStatus&&<div className="empty-state library-empty"><h2>Không tìm thấy bài học phù hợp</h2><p>Thử đổi từ khóa hoặc xem toàn bộ bài học mẫu.</p><div><button className="button primary" onClick={()=>resetFilters(true)}>Xem tất cả bài học</button><button className="button outline" onClick={()=>{searchInput.current?.focus();searchInput.current?.select()}}>Tìm lại</button></div></div>}
  <div className="notice">Thư viện hiện có bài mẫu N5 và N4. Nội dung N3–N1 sẽ được bổ sung sau.</div>
 </div>;
}

type LessonPageProps = {prefs:Prefs;toggleReview:(id:string)=>void;markLearned:(id:string)=>void};
function LessonPage(props:LessonPageProps){
 const {id}=useParams();
 const {state}=useLocation();
 const sample=sampleLessons.find(item=>item.id===id);
 return id&&(isApiLessonId(id)||getApiLessonNavigation(state,id))
  ? <ApiLessonPage key={id} lessonId={id} {...props}/>
  : <LessonDetail {...props} lesson={sample}/>;
}
function ApiLessonPage({lessonId,...props}:LessonPageProps & {lessonId:string}){
 const resource=useLearningResource(lessonId,loadLesson);
 const location=useLocation();
 const returnTo=getLessonReturnTo(location.state);
 if(resource.state.status==='ready')return <LessonDetail {...props} lesson={resource.state.data}/>;
 return <>
  <NavLink className="back-link" to={{pathname:returnTo.pathname,search:returnTo.search}} replace>← {returnTo.label}</NavLink>
  <Heading eyebrow="HỌC TẬP" title={`Bài học ${lessonId}`}/>
  <LearningResourceStatus resource={resource} label={`bài học ${lessonId}`}/>
 </>;
}
function LessonDetail({prefs,toggleReview,markLearned,lesson:l}:LessonPageProps & {lesson?:Lesson}){const navigate=useNavigate();const location=useLocation();const returnTo=getLessonReturnTo(location.state);const apiLesson=getApiLessonNavigation(location.state,l?.id);
 const lessonState=createLessonNavigationState(returnTo,apiLesson);
 const hasPractice=apiLesson?hasLessonPractice(apiLesson.questionCount):isApiLessonId(l?.id)||hasLessonPractice(questionsForLesson(l?.id).length);
 const [showReading,setShowReading]=useState(prefs.furigana);
 if(!l)return <div className="empty-state">Không tìm thấy bài học.</div>;
 return <>
  <NavLink className="back-link" to={{pathname:returnTo.pathname,search:returnTo.search}} replace>← {returnTo.label}</NavLink>
  <Heading eyebrow={`${l.skill.toUpperCase()} · ${l.level}`} title={l.title} sub={l.detail} action={<button className={`button ${prefs.review.includes(l.id)?'soft':'outline'}`} onClick={()=>toggleReview(l.id)}><Bookmark size={16}/>{prefs.review.includes(l.id)?'Đã lưu':'Lưu ôn tập'}</button>}/>
  <div className="lesson-detail-layout">
   <article className={`detail-panel detail-panel-${l.skill.replaceAll(" ","-").toLowerCase()}`}>
    {l.listening?<>
     <ListeningPlayer audioPath={l.listening.audioPath}/>
     <details className="listening-transcript-disclosure">
      <summary>Lời thoại</summary>
      <ListeningTranscript transcript={l.listening.transcript}/>
     </details>
    </>:l.passage?<ReadingPassage text={l.passage}/>:<>
     <button type="button" className="detail-japanese" aria-pressed={showReading} aria-label={showReading?"Ẩn furigana":"Hiện furigana"} onClick={()=>setShowReading(!showReading)}><ruby>{l.japanese}{showReading&&<rt>{l.reading}</rt>}</ruby><span>Nhấn để {showReading?'ẩn':'hiện'} furigana</span></button>
     <h3>Ý nghĩa</h3><p>{l.meaning}</p>
     <h3>Ghi nhớ</h3><p>{l.detail}</p>
     <h3>Ví dụ</h3>{l.examples.map((e,i)=><div className="example" key={i}><button type="button" className="jp-line" aria-pressed={showReading} aria-label={showReading?"Ẩn furigana ví dụ":"Hiện furigana ví dụ"} onClick={()=>setShowReading(!showReading)}><ruby>{e.jp}{showReading&&<rt>{e.reading}</rt>}</ruby></button><p>{e.vi}</p></div>)}
    </>}
    {l.skill==='Nghe hiểu'&&!l.listening&&<p className="setup-note">Bài này chưa có audio.</p>}
    <div className="practice-callout">{hasPractice?<><b>Luyện tập cùng bài học</b><p>Trả lời câu hỏi về nội dung vừa học và xem giải thích sau khi nộp.</p><button className="button outline" onClick={()=>navigate(`/quiz?lessonId=${encodeURIComponent(l.id)}`,{state:lessonState})}>Luyện bài này <ChevronRight size={15} aria-hidden="true"/></button></>:<p>Bài này chưa có câu hỏi mẫu.</p>}</div>
    <button className="button primary" onClick={()=>markLearned(l.id)}><Check size={16}/> Đánh dấu đã học</button>
   </article>
   <aside className="detail-aside"><span className="eyebrow">TIẾN ĐỘ BÀI HỌC</span><div className="aside-number">{prefs.learned.includes(l.id)?'100':'0'}<small>%</small></div><div className="progress"><i style={{width:prefs.learned.includes(l.id)?'100%':'0%'}}/></div><p>{prefs.learned.includes(l.id)?'Bạn đã hoàn thành bài học này.':'Bắt đầu học để ghi nhận tiến độ.'}</p><hr/><span className="eyebrow">CHỦ ĐỀ</span><p>{l.topic}</p><span className="eyebrow">CẤP ĐỘ</span><p>{l.level}</p></aside>
  </div>
 </>;
}
function ReviewPage({prefs,toggleReview,removeReview,navigate}:{prefs:Prefs;toggleReview:(id:string)=>void;removeReview:(ids:string[])=>void;navigate:NavigateFunction}){const location=useLocation();const [skill,setSkill]=useState('Tất cả');const [selected,setSelected]=useState<string[]>([]);const [query,setQuery]=useState('');const [sort,setSort]=useState<ReviewSort>('Mới lưu');const [level,setLevel]=useState('Tất cả');const {lessons,complete}=useLessonCatalog();const items=lessons.filter(l=>prefs.review.includes(l.id)&&(skill==='Tất cả'||l.skill===skill)&&(level==='Tất cả'||l.level===level)&&`${l.title} ${l.meaning}`.toLowerCase().includes(query.toLowerCase()));const orderedItems=sortReviewItems(items,prefs.review,sort);const checked=selected.filter(id=>prefs.review.includes(id));return <><Heading eyebrow="GÓC ÔN TẬP" title="Danh sách đã lưu" sub={`${prefs.review.length} mục đang chờ bạn ôn lại.`} action={<button className="button primary" disabled={!items.length} onClick={()=>navigate('/review/session')}>Bắt đầu ôn tập <ChevronRight size={16}/></button>}/><div className="filter-panel"><div className="search-field"><Search size={17}/><input placeholder="Tìm trong danh sách..." value={query} onChange={e=>setQuery(e.target.value)}/></div><select value={skill} onChange={e=>setSkill(e.target.value)}><option>Tất cả</option>{lessonSkills.map(s=><option key={s}>{s}</option>)}</select><select value={level} onChange={e=>setLevel(e.target.value)}><option>Tất cả</option><option>N5</option><option>N4</option></select><select value={sort} onChange={e=>setSort(e.target.value as ReviewSort)}><option>Mới lưu</option><option>A → Z</option><option>Cấp độ</option></select><button className="button outline" onClick={()=>setSelected(orderedItems.map(x=>x.id))}>Chọn tất cả</button></div>{checked.length>0&&<div className="bulkbar">Đã chọn {checked.length} mục <button onClick={()=>{removeReview(checked);setSelected([])}}>Xóa khỏi danh sách</button><button onClick={()=>navigate(reviewSessionPath(checked))}>Ôn các mục đã chọn</button></div>}{!complete&&prefs.review.length>0&&<CatalogStatus/>}{items.length?<div className="review-list">{orderedItems.map(l=><div className="review-row" key={l.id}><input type="checkbox" checked={selected.includes(l.id)} onChange={e=>setSelected(e.target.checked?[...selected,l.id]:selected.filter(x=>x!==l.id))}/><span className="review-glyph">{l.japanese.slice(0,2)}</span><div className="review-content"><b>{l.title}</b><small>{l.skill} · {l.level} · {l.meaning}</small></div><button className="text-link" onClick={()=>navigate(`/learn/${l.id}`,{state:createLessonNavigationState(location)})}>Mở</button><button className="save-button is-saved" onClick={()=>toggleReview(l.id)} title="Xóa khỏi danh sách"><Bookmark size={17}/></button></div>)}</div>:(complete||!prefs.review.length)&&<div className="empty-state"><Bookmark size={24}/><h3>Danh sách đang trống</h3><p>Lưu kanji, từ vựng, ngữ pháp hoặc bài nghe để ôn lại tại đây.</p><button className="button primary" onClick={()=>navigate('/library')}>Khám phá thư viện</button></div>}</>}
function FlashcardNote({lessonId}:{lessonId:string}){
 const resource=useLearningResource(lessonId,loadFullLesson);
 if(resource.state.status!=='ready')return <LearningResourceStatus resource={resource} label="ghi nhớ và ví dụ"/>;
 const {detail,examples:[example]}=resource.state.data;
 return <><p>{detail}</p>{example&&<p>{example.jp}<br/><small>{example.vi}</small></p>}</>;
}
function ReviewSession({prefs,markLearned}:{prefs:Prefs;markLearned:(id:string)=>void}){const [mode,setMode]=useState('flashcard');const [count,setCount]=useState('Tất cả');const [order,setOrder]=useState('Tuần tự');const [skill,setSkill]=useState('');const [started,setStarted]=useState(false);const [index,setIndex]=useState(0);const [revealed,setRevealed]=useState(false);const [params]=useSearchParams();const {lessons,loading,complete}=useLessonCatalog();const chosen=params.get('ids');const pool=reviewSessionPool(prefs.review,chosen);const reviewSkills=lessonSkills.filter(s=>lessons.some(l=>pool.includes(l.id)&&l.skill===s));const activeSkill=skill||reviewSkills[0]||'';const items=useMemo(()=>{let list=lessons.filter(l=>pool.includes(l.id)&&l.skill===activeSkill);if(count!=='Tất cả')list=list.slice(0,Number(count));if(order==='Ngẫu nhiên')list=[...list].sort(()=>Math.random()-.5);return list},[lessons,prefs.review,chosen,count,order,activeSkill]);if(!started&&loading&&pool.length)return <><Heading eyebrow="PHIÊN ÔN TẬP" title="Sẵn sàng ghi nhớ?"/><CatalogStatus/></>;if(!started)return <><Heading eyebrow="PHIÊN ÔN TẬP" title="Sẵn sàng ghi nhớ?" sub={chosen===null?'Mỗi phiên tập trung vào một kỹ năng để bạn học sâu hơn.':`Chỉ ôn ${pool.length} mục bạn đã chọn, mỗi phiên một kỹ năng.`}/><div className="setup-card"><label>Kỹ năng<select value={activeSkill} onChange={e=>setSkill(e.target.value)}>{reviewSkills.map(s=><option key={s}>{s}</option>)}</select></label><label>Chế độ<select value={mode} onChange={e=>setMode(e.target.value)}><option value="flashcard">Flashcard</option><option value="quiz">Trắc nghiệm</option></select></label><label>Số lượng<select value={count} onChange={e=>setCount(e.target.value)}>{['5','10','20','Tất cả'].map(x=><option key={x}>{x}</option>)}</select></label><label>Thứ tự<select value={order} onChange={e=>setOrder(e.target.value)}><option>Tuần tự</option><option>Ngẫu nhiên</option></select></label><button className="button primary" disabled={!items.length} onClick={()=>setStarted(true)}><Play size={16}/> Bắt đầu · {items.length} mục</button>{!items.length&&(complete||!pool.length)&&<p>Hãy lưu nội dung từ thư viện trước.</p>}</div>{!complete&&pool.length>0&&<CatalogStatus/>}</>;if(!items.length)return <div className="empty-state">Không có nội dung trong phiên.</div>;if(mode==='quiz')return <ReviewQuiz lessonIds={items.map(l=>l.id).join(',')} onExit={()=>setStarted(false)}/>;const item=items[index%items.length];return <><Heading eyebrow={`FLASHCARD · ${index+1}/${items.length}`} title="Ôn tập" action={<button className="button outline" onClick={()=>setStarted(false)}>Kết thúc</button>}/><div className="session-card"><span className="pill">{item.skill} · {item.level}</span><div className="session-question">{item.japanese}</div>{revealed?<div className="session-answer"><b>{item.meaning}</b><FlashcardNote key={item.id} lessonId={item.id}/></div>:<button className="button primary" onClick={()=>setRevealed(true)}>Hiện đáp án</button>}</div>{revealed&&<div className="session-actions"><button className="button outline" onClick={()=>{setIndex((index+1)%items.length);setRevealed(false)}}><RotateCcw size={16}/> Chưa nhớ</button><button className="button primary" onClick={()=>{markLearned(item.id);setIndex((index+1)%items.length);setRevealed(false)}}><Check size={16}/> Đã nhớ</button></div>}</>}

type QuizPreset = { questions: Question[]; scope: QuizScope };

function QuizRetryError({message,resultId,account=false}:{message:string;resultId?:string;account?:boolean}) {
 const {state}=useLocation();
 return <div className="empty-state" role="alert">
  <h1>Không thể làm lại lượt này</h1>
  <p>{message}</p>
  <NavLink className="button primary" to={resultId?(account?accountAttemptPath(resultId):`/quiz/results/${encodeURIComponent(resultId)}`):'/progress'} state={state}>{resultId?'Về kết quả':'Về Tiến độ'}</NavLink>
 </div>;
}

function QuizPage({prefs,onComplete,auth}:{prefs:Prefs;onComplete:PrepareQuizSubmission;auth:AuthSession}) {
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
  <NavLink className="back-link" to="/quiz">← Về Kiểm tra</NavLink>
  <Heading eyebrow="BÀI LUYỆN MẪU" title={n5MixedTitle}/>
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
  <NavLink className="back-link" to={`/learn/${encodeURIComponent(lessonId)}`} state={lessonState}>← Về bài học</NavLink>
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

 if(!preset&&lessonId!==undefined&&(!lesson||!lessonQuestions.length))return <div className="empty-state">
  <h1>{lesson?'Chưa có câu hỏi mẫu':'Không tìm thấy bài học'}</h1>
  <p>{lesson?`Bài “${lesson.title}” chưa có câu hỏi luyện tập mẫu.`:'Liên kết luyện tập có ID bài học không hợp lệ.'}</p>
  <button className="button primary" onClick={()=>navigate(lesson?`/learn/${lesson.id}`:'/library',{state:lesson?lessonState:undefined})}>{lesson?'Về bài học':'Về thư viện'}</button>
 </div>;

 if(!attempt)return <>
  <Heading eyebrow="LUYỆN TẬP CÓ MỤC TIÊU" title="Tạo bài kiểm tra" sub="Chọn cấp độ, kỹ năng và số câu phù hợp với bạn."
   action={<NavLink className="button outline" to={`/quiz?practice=${n5MixedPractice}`}>{n5MixedTitle}</NavLink>}/>
  <div className="setup-card quiz-setup">
   <label>Cấp độ JLPT<select value={level} onChange={e=>setLevel(e.target.value)}>{['N5','N4','Tất cả'].map(value=><option key={value}>{value}</option>)}</select></label>
   <label>Kỹ năng<select value={skill} onChange={e=>setSkill(e.target.value)}><option>Tất cả</option>{lessonSkills.filter(value=>questions.some(q=>q.skill===value)).map(value=><option key={value}>{value}</option>)}</select></label>
   <label>Chủ đề / phạm vi<select value={topic} onChange={e=>setTopic(e.target.value)}><option>Tất cả</option>{[...new Set(questions.map(q=>q.topic))].map(value=><option key={value}>{value}</option>)}</select></label>
   <label>Số câu hỏi<select value={size} onChange={e=>setSize(e.target.value)}>{['5','10','20'].map(value=><option key={value}>{value}</option>)}</select></label>
   <div className="setup-note">Ngân hàng demo hiện có {questions.length} câu hỏi ở cấp độ N5 và N4. Phạm vi này có {selected.length} câu để làm.</div>
   <button className="button primary" disabled={!selected.length} onClick={()=>start(createQuizAttempt(selected,{type:'custom',level}))}><Play size={16} aria-hidden="true"/> Bắt đầu kiểm tra</button>
   {!selected.length&&<div className="setup-note">Chưa có câu hỏi mẫu phù hợp với bộ lọc này.</div>}
  </div>
  <div className="section-title"><div><span className="eyebrow">BÀI KIỂM TRA GẦN ĐÂY</span><h2>Lịch sử kết quả</h2></div></div>
  <QuizHistory results={prefs.quizResults} legacy={prefs.history}/>
 </>;

 const question=attempt.questions[idx];
 const answered=answers.filter(choice=>choice!==null).length;
 const skipped=attempt.questions.length-answered;
 const title=attempt.type==='mixed'?n5MixedQuizTitle(attempt.retrySkill):attempt.type==='lesson'?attempt.lessonTitle??lesson?.title??fallbackTitle??'Luyện theo bài':'Bài kiểm tra tự chọn';
 const category=attempt.missedRetryOf?'LUYỆN LẠI CÂU SAI VÀ BỎ QUA':attempt.type==='lesson'?'LUYỆN THEO BÀI':attempt.type==='mixed'?'BÀI LUYỆN MẪU':'BÀI KIỂM TRA';
 return <div className="quiz-active">
  <div className="quiz-top"><div><div className="eyebrow">{category} · {attempt.level}</div><h1>{title}</h1></div><button className="button outline" onClick={event=>openConfirm(event.currentTarget)}>{accountDraft?'Thử lại':'Nộp bài'}</button></div>
  {!confirm&&accountDraft&&saveError&&<p role="alert">{saveError.message}</p>}
  <div className="quiz-compact-nav" aria-label="Tiến độ câu hỏi">
   <div><strong>Câu {idx+1}/{attempt.questions.length}</strong><span>{answered}/{attempt.questions.length} câu đã trả lời</span></div>
   <button className="button outline" aria-haspopup="dialog" onClick={event=>{dialogReturnFocus.current=event.currentTarget;setListOpen(true)}}>Danh sách câu</button>
  </div>
  <div className="quiz-layout learning-workspace">
   <article className="question-card">
    <div className="question-progress"><i style={{width:`${(idx+1)/attempt.questions.length*100}%`}}/></div>
    <span className="pill">Câu {idx+1}/{attempt.questions.length} · {question.level} · {question.skill}</span>
    <h2 className="quiz-question" id="quiz-question-heading" ref={questionHeading} tabIndex={-1}>{question.prompt}</h2>
    {attempt.passage&&<ReadingPassage text={attempt.passage}/>}
    {attempt.listening&&<ListeningPlayer audioPath={attempt.listening.audioPath}/>}
    <fieldset className="option-list quiz-answer-options" aria-labelledby="quiz-question-heading" role="radiogroup" disabled={accountDraft}>
     <legend className="sr-only">Chọn một đáp án</legend>
     {question.options.map((option,index)=><label key={`${question.id}-${index}`} className={`quiz-option ${answers[idx]===index?'chosen':''}`}>
      <input type="radio" name={`quiz-answer-${attempt.id}-${question.id}`} value={index} checked={answers[idx]===index} onChange={()=>setAnswers(previous=>previous.map((choice,i)=>i===idx?index:choice))}/>
      <span className="quiz-option-text">{String.fromCharCode(65+index)}. {option}</span>
     </label>)}
    </fieldset>
    <div className="quiz-controls">
     <div className="quiz-step-controls">
      <button className="button outline" disabled={idx===0} onClick={()=>goToQuestion(idx-1)}>← Trước</button>
      <button className="button primary" onClick={event=>idx<attempt.questions.length-1?goToQuestion(idx+1):openConfirm(event.currentTarget)}>{idx===attempt.questions.length-1?'Hoàn tất':'Tiếp theo →'}</button>
     </div>
     <button className={`button quiz-flag-button ${flag.includes(idx)?'soft':'outline'}`} aria-pressed={flag.includes(idx)} onClick={()=>setFlag(previous=>previous.includes(idx)?previous.filter(i=>i!==idx):[...previous,idx])}><Flag size={16} aria-hidden="true"/>{flag.includes(idx)?'Đã đánh dấu':'Đánh dấu xem lại'}</button>
    </div>
   </article>
   <aside className="question-nav quiz-desktop-nav" aria-labelledby="question-nav-title"><h2 id="question-nav-title">Danh sách câu hỏi</h2><p>{answered}/{attempt.questions.length} câu đã trả lời</p><QuizQuestionMap attempt={attempt} current={idx} answers={answers} flagged={flag} onSelect={goToQuestion}/><p className="question-map-legend"><Flag size={14} aria-hidden="true"/> Đã đánh dấu để xem lại</p></aside>
  </div>
  {listOpen&&<ModalDialog titleId="question-list-title" returnFocus={dialogReturnFocus} onClose={()=>setListOpen(false)} className="question-list-dialog">
   <button className="modal-close" aria-label="Đóng danh sách câu hỏi" onClick={()=>setListOpen(false)}><X aria-hidden="true"/></button>
   <h2 id="question-list-title">Danh sách câu hỏi</h2><p>{answered} đã trả lời · {skipped} chưa trả lời</p>
   <QuizQuestionMap attempt={attempt} current={idx} answers={answers} flagged={flag} onSelect={goToQuestion}/>
   <p className="question-map-legend"><Flag size={14} aria-hidden="true"/> Đã đánh dấu để xem lại</p>
   <button className="button outline" data-dialog-initial-focus onClick={()=>setListOpen(false)}>Tiếp tục làm</button>
  </ModalDialog>}
  {confirm&&<ModalDialog titleId="quiz-submit-title" descriptionId="quiz-submit-description" returnFocus={dialogReturnFocus} onClose={closeConfirm}>
   <button className="modal-close" aria-label="Đóng xác nhận nộp bài" disabled={saving} onClick={closeConfirm}><X aria-hidden="true"/></button><span className="stat-icon lilac"><CircleHelp aria-hidden="true"/></span>
   <h2 id="quiz-submit-title">Nộp bài kiểm tra?</h2>
   <div id="quiz-submit-description"><p>Đã trả lời: <b>{answered}/{attempt.questions.length}</b> câu.<br/>Bỏ qua: <b>{skipped}</b> câu chưa trả lời.</p><p>Sau khi nộp, bạn sẽ xem được đáp án và giải thích.</p></div>
   {saveError&&<p role="alert">{saveError.message}</p>}
   {saving&&<p role="status">Đang lưu kết quả…</p>}
   <div className="modal-actions"><button className="button outline" data-dialog-initial-focus disabled={saving} onClick={closeConfirm}>{accountDraft?'Xem lại bài':'Tiếp tục làm'}</button><button className="button primary" disabled={saving} onClick={finish}>{accountDraft||saveError?.retry?'Thử lại':'Nộp bài'}</button></div>
  </ModalDialog>}
 </div>;
}

function ProgressPage({prefs,auth}:{prefs:Prefs;auth:AuthSession}) {
 const {lessons,complete}=useLessonCatalog();
 const total=prefs.history.length+prefs.quizResults.length;
 const signedIn=auth.session.status==='ready'&&Boolean(auth.session.user);
 return <>
  <Heading eyebrow="HÀNH TRÌNH CỦA BẠN" title="Tiến độ học tập" sub={`Mục tiêu JLPT hiện tại: ${prefs.level}. Cứ tiếp tục đều đặn nhé!`}/>
  <div className="stats-grid">
   <div className="stat-card"><span className="stat-icon lilac"><BookOpen/></span><div className="stat-label">Bài đã học</div><strong>{prefs.learned.length}</strong></div>
   <div className="stat-card"><span className="stat-icon blue"><Target/></span><div className="stat-label">{signedIn?'Bài đánh giá trên thiết bị':'Bài đánh giá'}</div><strong>{total}</strong></div>
   <div className="stat-card"><span className="stat-icon peach"><Bookmark/></span><div className="stat-label">Mục chờ ôn</div><strong>{prefs.review.length}</strong></div>
  </div>
  <div className="section-title"><div><span className="eyebrow">LỊCH SỬ GẦN ĐÂY</span><h2>Hoạt động của bạn</h2></div></div>
  {prefs.learned.length>0&&!complete&&<CatalogStatus/>}
  {prefs.learned.length?<div className="history-list">{prefs.learned.slice().reverse().map(id=>{
   const lesson=lessons.find(item=>item.id===id);
   return lesson?<div className="review-row" key={id}><span className="review-glyph">{lesson.japanese.slice(0,2)}</span><div className="review-content"><b>{lesson.title}</b><small>{lesson.skill} · {lesson.level}</small></div><span className="completed-tag">Đã học</span></div>:null;
  })}</div>:<div className="empty-state">Hoạt động học tập của bạn sẽ xuất hiện ở đây.</div>}
  <AccountProgress auth={auth}/>
  <div className="section-title"><div><span className="eyebrow">KẾT QUẢ ĐÁNH GIÁ</span><h2>{signedIn?'Kết quả luyện tập trên thiết bị':'Kết quả luyện tập'}</h2></div></div>
  {total?<>
   <p className="progress-quiz-caption">{total} lượt đánh giá đã lưu · {prefs.quizResults.length} lượt có dữ liệu luyện tập, {prefs.history.length} bản ghi cũ / thi thử.</p>
   <QuizHistory results={prefs.quizResults} legacy={prefs.history} groupSkillRetries/>
  </>:<div className="empty-state">Chưa có bài đánh giá nào.</div>}
 </>;
}
function SettingsPage({prefs,update,auth,study}:{prefs:Prefs;update:(p:Partial<StudySettings>)=>void;auth:AuthSession;study:AccountStudy}) {
 return <>
  <Heading eyebrow="CÁ NHÂN HÓA" title="Cài đặt" sub="Điều chỉnh trải nghiệm học phù hợp với bạn."/>
  <div className="settings-layout">
   <nav className="settings-nav"><a href="#profile">Hồ sơ</a><a href="#learning">Mục tiêu học</a><a href="#preferences">Tùy chọn</a><a href="#account">Tài khoản</a></nav>
   <div className="settings-panels">
    <section className="settings-panel" id="profile">
     <h2>Thông tin hồ sơ</h2><p>{study.accountId?'Hồ sơ, mục tiêu và tùy chọn được lưu vào tài khoản của bạn.':'Tùy chọn hồ sơ lưu trên thiết bị này.'}</p>
     <label>Tên hiển thị<input value={prefs.name} maxLength={80} onChange={e=>update({name:e.target.value})}/></label>
    </section>
    <section className="settings-panel" id="learning">
     <h2>Mục tiêu học tập</h2><p>Thiết lập lộ trình học tiếng Nhật của bạn.</p>
     <label>Trình độ JLPT mục tiêu<select value={prefs.level} onChange={e=>update({level:e.target.value})}>{['N5','N4','N3','N2','N1'].map(x=><option key={x}>{x}</option>)}</select></label>
     <label>Mục tiêu hằng ngày<select value={prefs.dailyQuizzes} onChange={e=>update({dailyQuizzes:Number(e.target.value)})}>{DAILY_QUIZ_OPTIONS.map(x=><option key={x} value={x}>{x} lượt quiz mỗi ngày</option>)}</select></label>
    </section>
    <section className="settings-panel" id="preferences">
     <h2>Tùy chọn</h2><p>Cá nhân hóa cách học.</p>
     <Toggle label="Hiện furigana" checked={prefs.furigana} onChange={v=>update({furigana:v})}/>
    </section>
    <section className="settings-panel" id="account">
     <h2>Tài khoản</h2>
     <AuthAccount auth={auth}/>
     <StudySyncStatus study={study}/>
     <button className="text-link" onClick={()=>{localStorage.removeItem(KEY);localStorage.removeItem(ACTIVITY_KEY);localStorage.removeItem(STUDY_KEY);location.reload()}}>Xóa dữ liệu học trên thiết bị</button>
    </section>
   </div>
  </div>
 </>;
}
function Toggle({label,checked,onChange}:{label:string;checked:boolean;onChange:(v:boolean)=>void}){return <label className="toggle-row"><span>{label}</span><button role="switch" aria-checked={checked} className={`toggle ${checked?'on':''}`} onClick={()=>onChange(!checked)}><i/></button></label>}
function WelcomePage({navigate}:{navigate:(p:string)=>void}){return <div className="onboarding-card"><span className="brand-mark">言</span><span className="eyebrow">BẮT ĐẦU HÀNH TRÌNH</span><h1>Rất vui được học cùng bạn!</h1><p>Hãy cá nhân hóa lộ trình để Kotoba gợi ý nội dung phù hợp với mục tiêu tiếng Nhật của bạn.</p><button className="button primary" onClick={()=>navigate('/onboarding/level')}>Thiết lập lộ trình <ChevronRight size={16}/></button><button className="text-link" onClick={()=>navigate('/')}>Để sau</button></div>}
function LevelPage({prefs,update,navigate}:{prefs:Prefs;update:(p:Partial<StudySettings>)=>void;navigate:(p:string)=>void}){return <div className="onboarding-card"><span className="eyebrow">BƯỚC 1 / 2</span><h1>Bạn đang hướng tới cấp độ nào?</h1><p>Chọn mục tiêu JLPT để cá nhân hóa nội dung học.</p><div className="level-options">{['N5','N4','N3','N2','N1'].map(x=><button key={x} className={prefs.level===x?'active':''} onClick={()=>update({level:x})}><b>{x}</b><small>{x==='N5'?'Mới bắt đầu':x==='N4'?'Sơ cấp':x==='N3'?'Trung cấp':x==='N2'?'Trên trung cấp':'Nâng cao'}</small></button>)}</div><div className="onboard-actions"><button className="button outline" onClick={()=>navigate('/welcome')}>Quay lại</button><button className="button primary" onClick={()=>navigate('/onboarding/goal')}>Tiếp tục <ChevronRight size={16}/></button></div></div>}
function GoalPage({prefs,update,navigate}:{prefs:Prefs;update:(p:Partial<StudySettings>)=>void;navigate:(p:string)=>void}){return <div className="onboarding-card"><span className="eyebrow">BƯỚC 2 / 2</span><h1>Mỗi ngày bạn muốn làm mấy lượt quiz?</h1><p>Mục tiêu nhỏ và đều đặn sẽ giúp bạn tiến bộ bền vững.</p><div className="goal-options">{DAILY_QUIZ_OPTIONS.map(x=><button className={prefs.dailyQuizzes===x?'active':''} key={x} onClick={()=>update({dailyQuizzes:x})}><b>{x} lượt</b><small>{x<=1?'Nhẹ nhàng':x<=3?'Cân bằng':'Tập trung'}</small></button>)}</div><div className="onboard-actions"><button className="button outline" onClick={()=>navigate('/onboarding/level')}>Quay lại</button><button className="button primary" onClick={()=>navigate('/onboarding/done')}>Hoàn tất <Check size={16}/></button></div></div>}
function DonePage({prefs,update,navigate}:{prefs:Prefs;update:(p:Partial<StudySettings>)=>void;navigate:(p:string)=>void}){return <div className="onboarding-card done-card"><span className="done-mark"><Check size={28}/></span><span className="eyebrow">LỘ TRÌNH ĐÃ SẴN SÀNG</span><h1>Bắt đầu thật nhẹ nhàng nhé!</h1><p>Mục tiêu của bạn: <b>{prefs.level}</b> · <b>{prefs.dailyQuizzes} lượt quiz mỗi ngày</b></p><button className="button primary" onClick={()=>{update({onboarded:true});navigate('/')}}>Đến trang tổng quan <ChevronRight size={16}/></button></div>}
