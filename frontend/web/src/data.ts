import type { ListeningMaterial } from './listening';

export const lessonSkills = ['Kanji', 'Từ vựng', 'Ngữ pháp', 'Nghe hiểu', 'Đọc hiểu'] as const;
export type Skill = typeof lessonSkills[number];
export type Lesson = { id:string; title:string; skill:Skill; level:'N5'|'N4'; topic:string; japanese:string; reading:string; meaning:string; detail:string; examples:{jp:string; reading:string; vi:string}[]; passage?:string; listening?:ListeningMaterial };
export const lessons:Lesson[] = [
 {id:'k1',title:'日 — Mặt trời, ngày',skill:'Kanji',level:'N5',topic:'Thiên nhiên',japanese:'日',reading:'にち・ひ',meaning:'ngày, mặt trời',detail:'Bộ 日 thường xuất hiện trong từ chỉ thời gian và mặt trời.',examples:[{jp:'日本語を勉強します。',reading:'にほんごをべんきょうします。',vi:'Tôi học tiếng Nhật.'},{jp:'日曜日に休みます。',reading:'にちようびにやすみます。',vi:'Tôi nghỉ vào Chủ nhật.'}]},
 {id:'k2',title:'食 — Ăn',skill:'Kanji',level:'N5',topic:'Đời sống',japanese:'食',reading:'しょく・た',meaning:'ăn, thức ăn',detail:'Động từ 食べる là một trong những động từ cơ bản nhất.',examples:[{jp:'朝ご飯を食べます。',reading:'あさごはんをたべます。',vi:'Tôi ăn sáng.'}]},
 {id:'k3',title:'新 — Mới',skill:'Kanji',level:'N4',topic:'Đời sống',japanese:'新',reading:'しん・あたら',meaning:'mới',detail:'Dùng để miêu tả điều mới hoặc vừa được tạo ra.',examples:[{jp:'新しい本を買いました。',reading:'あたらしいほんをかいました。',vi:'Tôi đã mua sách mới.'}]},
 {id:'v1',title:'水（みず）',skill:'Từ vựng',level:'N5',topic:'Đồ ăn',japanese:'水',reading:'みず',meaning:'nước',detail:'Danh từ chỉ nước, thường dùng khi gọi đồ uống.',examples:[{jp:'水を一杯ください。',reading:'みずをいっぱいください。',vi:'Cho tôi một cốc nước.'}]},
 {id:'v2',title:'約束（やくそく）',skill:'Từ vựng',level:'N4',topic:'Giao tiếp',japanese:'約束',reading:'やくそく',meaning:'lời hứa, cuộc hẹn',detail:'約束をする nghĩa là hẹn hoặc hứa với ai đó.',examples:[{jp:'友達と約束があります。',reading:'ともだちとやくそくがあります。',vi:'Tôi có hẹn với bạn.'}]},
 {id:'g1',title:'〜てください',skill:'Ngữ pháp',level:'N5',topic:'Yêu cầu',japanese:'ここに名前を書いてください。',reading:'ここになまえをかいてください。',meaning:'Xin hãy viết tên vào đây.',detail:'Dùng thể て + ください để yêu cầu hoặc nhờ ai làm việc gì một cách lịch sự.',examples:[{jp:'ゆっくり話してください。',reading:'ゆっくりはなしてください。',vi:'Xin hãy nói chậm.'}]},
 {id:'g2',title:'〜たことがある',skill:'Ngữ pháp',level:'N4',topic:'Trải nghiệm',japanese:'日本へ行ったことがあります。',reading:'にほんへいったことがあります。',meaning:'Tôi đã từng đến Nhật.',detail:'Vた + ことがあります diễn tả trải nghiệm đã từng có trong quá khứ.',examples:[{jp:'すしを食べたことがあります。',reading:'すしをたべたことがあります。',vi:'Tôi đã từng ăn sushi.'}]},
 {id:'l1',title:'Ở quán cà phê',skill:'Nghe hiểu',level:'N5',topic:'Đời sống',japanese:'コーヒーを一つお願いします。',reading:'こーひーをひとつおねがいします。',meaning:'Cho tôi một cà phê.',detail:'Nghe hội thoại gọi món để nhận biết món gọi, nơi uống và số tiền phải trả.',examples:[]},
 {id:'l2',title:'Hẹn gặp cuối tuần',skill:'Nghe hiểu',level:'N4',topic:'Giao tiếp',japanese:'土曜日に映画を見ませんか。',reading:'どようびにえいがをみませんか。',meaning:'Thứ Bảy đi xem phim nhé?',detail:'Nghe lời mời và xác định thời gian, địa điểm.',examples:[{jp:'土曜日に映画を見ませんか。',reading:'どようびにえいがをみませんか。',vi:'Thứ Bảy đi xem phim nhé?'}]},
 {id:'r1',title:'Thông báo thư viện',skill:'Đọc hiểu',level:'N5',topic:'Thông báo',japanese:'図書館のお知らせ',reading:'としょかんのおしらせ',meaning:'Thông báo của thư viện',detail:'Đọc thông báo để xác định ngày nghỉ, giờ mở cửa và giờ đóng cửa.',examples:[]}
];
export type Question = { id:string; lessonId?:string; prompt:string; options:string[]; answer:number; explanation:string; level:'N5'|'N4'; skill:Skill; topic:string };
export const questions:Question[] = [
 {id:'v1-reading',lessonId:'v1',prompt:'「水」の読み方はどれですか。',options:['みず','ひ','き','やま'],answer:0,explanation:'水 đọc là みず, nghĩa là nước.',level:'N5',skill:'Từ vựng',topic:'Đồ ăn'},
 {id:'g1-meaning',lessonId:'g1',prompt:'「ゆっくり話してください。」の意味は？',options:['Xin hãy nói chậm.','Tôi nói tiếng Nhật.','Hãy viết tên.','Tôi đã từng nói.'],answer:0,explanation:'ゆっくり là chậm rãi; 話してください là lời yêu cầu hãy nói.',level:'N5',skill:'Ngữ pháp',topic:'Yêu cầu'},
 {id:'v2-meaning',lessonId:'v2',prompt:'約束（やくそく）の意味はどれですか。',options:['Thư viện','Thời tiết','Lời hứa, cuộc hẹn','Bữa ăn'],answer:2,explanation:'約束 nghĩa là lời hứa hoặc cuộc hẹn.',level:'N4',skill:'Từ vựng',topic:'Giao tiếp'},
 {id:'g2-experience',lessonId:'g2',prompt:'日本へ行ったことがあります。',options:['Tôi sẽ đi Nhật.','Tôi đã từng đến Nhật.','Tôi đang ở Nhật.','Tôi không đi Nhật.'],answer:1,explanation:'Vたことがある diễn tả trải nghiệm đã từng.',level:'N4',skill:'Ngữ pháp',topic:'Trải nghiệm'},
 {id:'l1-order',lessonId:'l1',prompt:'店員：いらっしゃいませ。客：コーヒーを一つお願いします。客は何を注文しましたか。',options:['Một cốc trà','Một cà phê','Một chiếc bánh','Một chai nước'],answer:1,explanation:'Khách gọi コーヒーを一つ, nghĩa là một cà phê.',level:'N5',skill:'Nghe hiểu',topic:'Đời sống'},
 {id:'n5-library-closed',prompt:'図書館は月曜日から金曜日まで開いています。土曜日と日曜日は休みです。図書館はいつ休みですか。',options:['Thứ Hai','Thứ Tư','Thứ Bảy và Chủ nhật','Mỗi buổi sáng'],answer:2,explanation:'Thông báo nói thư viện nghỉ thứ Bảy và Chủ nhật.',level:'N5',skill:'Từ vựng',topic:'Đời sống'},
 {id:'k1-meaning',lessonId:'k1',prompt:'Chữ Kanji「日」có nghĩa nào sau đây?',options:['Ngày, mặt trời','Nước','Ngọn núi','Ăn'],answer:0,explanation:'日 mang nghĩa ngày hoặc mặt trời, thường gặp trong từ chỉ thời gian.',level:'N5',skill:'Kanji',topic:'Thiên nhiên'},
 {id:'k1-reading',lessonId:'k1',prompt:'Chọn cặp cách đọc của「日」đã học trong bài.',options:['みず・すい','にち・ひ','しょく・た','しん・あたら'],answer:1,explanation:'Bài học giới thiệu hai cách đọc にち và ひ của 日.',level:'N5',skill:'Kanji',topic:'Thiên nhiên'},
 {id:'k1-sunday',lessonId:'k1',prompt:'「日曜日に休みます。」có nghĩa là gì?',options:['Tôi học tiếng Nhật.','Tôi ăn sáng.','Tôi nghỉ vào Chủ nhật.','Tôi uống nước.'],answer:2,explanation:'日曜日（にちようび）là Chủ nhật; 休みます nghĩa là nghỉ.',level:'N5',skill:'Kanji',topic:'Thiên nhiên'},
 {id:'k1-example',lessonId:'k1',prompt:'Chọn câu có nghĩa “Tôi học tiếng Nhật.” trong ví dụ của bài.',options:['日曜日に休みます。','朝ご飯を食べます。','水を一杯ください。','日本語を勉強します。'],answer:3,explanation:'日本語（にほんご）là tiếng Nhật; 勉強します là học.',level:'N5',skill:'Kanji',topic:'Thiên nhiên'},
 {id:'v1-meaning',lessonId:'v1',prompt:'Từ「水（みず）」có nghĩa là gì?',options:['Cà phê','Nước','Cơm','Trà'],answer:1,explanation:'水 là danh từ chỉ nước.',level:'N5',skill:'Từ vựng',topic:'Đồ ăn'},
 {id:'v1-request',lessonId:'v1',prompt:'「水を一杯ください。」có nghĩa là gì?',options:['Tôi uống cà phê.','Hãy nói chậm.','Cho tôi một cốc nước.','Tôi ăn sáng.'],answer:2,explanation:'水を一杯ください là cách xin một cốc nước; 一杯 chỉ một cốc hoặc một ly.',level:'N5',skill:'Từ vựng',topic:'Đồ ăn'},
 {id:'v1-complete',lessonId:'v1',prompt:'Điền từ chỉ “nước”:「（　）を一杯ください。」',options:['山','日','本','水'],answer:3,explanation:'Điền 水 để có câu “Cho tôi một cốc nước.”',level:'N5',skill:'Từ vựng',topic:'Đồ ăn'},
 {id:'g1-form',lessonId:'g1',prompt:'Cấu trúc nào dùng để yêu cầu lịch sự trong bài?',options:['Thể た + ことがある','Thể て + ください','Danh từ + でした','Thể từ điển + ことができる'],answer:1,explanation:'Dùng động từ ở thể て + ください để lịch sự yêu cầu hoặc nhờ ai đó làm một việc.',level:'N5',skill:'Ngữ pháp',topic:'Yêu cầu'},
 {id:'g1-write',lessonId:'g1',prompt:'Điền vào câu:「ここに名前を（　）ください。」',options:['書きます','書いた','書いて','書く'],answer:2,explanation:'書く chuyển sang thể て là 書いて: ここに名前を書いてください — Xin hãy viết tên vào đây.',level:'N5',skill:'Ngữ pháp',topic:'Yêu cầu'},
 {id:'g1-request',lessonId:'g1',prompt:'Chọn câu yêu cầu “Xin hãy viết tên vào đây.”',options:['日本語を勉強します。','日曜日に休みます。','水を一杯ください。','ここに名前を書いてください。'],answer:3,explanation:'ここに là vào đây, 名前 là tên; 書いてください là hãy viết.',level:'N5',skill:'Ngữ pháp',topic:'Yêu cầu'}
];

export function questionsForLesson(lessonId: string | undefined): Question[] {
  return lessonId ? questions.filter(question => question.lessonId === lessonId) : [];
}
