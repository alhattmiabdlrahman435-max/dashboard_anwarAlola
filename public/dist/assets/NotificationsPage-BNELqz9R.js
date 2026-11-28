import{i as e,n as t,t as n}from"./jsx-runtime-bzQ4Vb5N.js";import{n as r,t as i}from"./PaginationBar-Cv0-ogRw.js";import{t as a}from"./clock-CLZEk7Dg.js";import{t as o}from"./funnel-BaImBvOz.js";import{t as s}from"./search-BDDfAQQr.js";import{t as ee}from"./send-C4AP0NyC.js";import{t as c}from"./sparkles-CK3acbR3.js";import{t as l}from"./user-CX2BdyPC.js";import{$ as te,B as ne,C as re,D as ie,E as u,F as ae,H as oe,K as d,L as se,P as ce,W as le,X as ue,d as f,k as de,l as fe,m as pe,ot as me,s as he,t as ge}from"./index-BbNv37mQ.js";import{t as _e}from"./useReverbChannel-CHh5phzg.js";var ve=d(`arrow-left-right`,[[`path`,{d:`M8 3 4 7l4 4`,key:`9rb6wj`}],[`path`,{d:`M4 7h16`,key:`6tx8e3`}],[`path`,{d:`m16 21 4-4-4-4`,key:`siv7j2`}],[`path`,{d:`M20 17H4`,key:`h6l3hr`}]]),ye=d(`pencil`,[[`path`,{d:`M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z`,key:`1a8usu`}],[`path`,{d:`m15 5 4 4`,key:`1mk7zo`}]]),be=d(`volume-2`,[[`path`,{d:`M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z`,key:`uqj9uw`}],[`path`,{d:`M16 9a5 5 0 0 1 0 6`,key:`1q6k2b`}],[`path`,{d:`M19.364 18.364a9 9 0 0 0 0-12.728`,key:`ijwkga`}]]),p=e(t(),1),m=n();function h(){let{lang:e,t,triggerConfirm:n,canAction:d,setToastMessage:h}=me(),{classes:g,availableGrades:_,fetchClasses:xe}=te(),{notifications:v,notificationsPagination:y,handleSendNotification:Se,handleMarkNotificationAsRead:Ce,handleDeleteNotification:we,handleUpdateNotification:Te,handleDeleteAllNotifications:Ee,fetchNotifications:De,loading:Oe}=ue(),[b,x]=(0,p.useState)(null),[S,ke]=(0,p.useState)(!1),{students:C,fetchStudents:Ae}=ge(),{teachers:w,fetchTeachers:je}=he(),{page:Me,perPage:Ne,search:T,setPage:E,setPerPage:Pe,setSearch:Fe}=r({moduleKey:`notifications`}),Ie=()=>{let e=new Date;return`${e.getFullYear()}-${String(e.getMonth()+1).padStart(2,`0`)}-${String(e.getDate()).padStart(2,`0`)}`},[D,O]=(0,p.useState)(`all`),[Le,k]=(0,p.useState)(!1),[A,Re]=(0,p.useState)(()=>Ie()),[ze,Be]=(0,p.useState)(null),Ve=(0,p.useMemo)(()=>{let e=new URLSearchParams;return e.set(`page`,Me),e.set(`per_page`,Ne),T&&e.set(`search`,T),A&&e.set(`date`,A),D===`parents`?e.set(`target_type`,`all_parents`):D===`teachers`?e.set(`target_type`,`all_teachers`):D===`classes`?e.set(`target_type`,`by_class`):D===`private`&&e.set(`target_type`,`by_student`),`?`+e.toString()},[Me,Ne,T,A,D]);(0,p.useEffect)(()=>{De(Ve)},[De,Ve]),_e(`public-notifications`,`notifications_changed`,()=>De(Ve)),(0,p.useEffect)(()=>{xe(),Ae(`?per_page=1000`),je(`?per_page=1000`)},[xe,Ae,je]);let[j,M]=(0,p.useState)(`parents`),N=(0,p.useMemo)(()=>g&&g.length>0?g.map(e=>e.name||`${e.grade} - ${e.section}`):_||[],[g,_]),[P,F]=(0,p.useState)(``),[He,I]=(0,p.useState)(null),[Ue,L]=(0,p.useState)(``),[R,We]=(0,p.useState)(``),[z,B]=(0,p.useState)(``),[V,Ge]=(0,p.useState)(``),[Ke,qe]=(0,p.useState)(``),[H,U]=(0,p.useState)(``),[W,G]=(0,p.useState)(``),[Je,K]=(0,p.useState)(``),[Ye,Xe]=(0,p.useState)(``),[q,J]=(0,p.useState)(()=>new Set),[Y,Ze]=(0,p.useState)(!1),Qe=N.includes(V)?V:N.length>0?N[0]:``,$e=Array.isArray(C)&&C.some(e=>String(e.id)===String(P)),et=$e?P:``,tt=Array.isArray(w)&&w.some(e=>String(e.id)===String(Ke))?Ke:``,nt=(0,p.useMemo)(()=>{let e=new Set;return(g||[]).forEach(t=>t.grade&&e.add(t.grade)),(C||[]).forEach(t=>t.grade&&e.add(t.grade)),Array.from(e)},[g,C]),rt=(0,p.useMemo)(()=>{if(!R)return[];let e=new Set;return(g||[]).forEach(t=>{t.grade===R&&t.section&&e.add(t.section)}),(C||[]).forEach(t=>{t.grade===R&&t.section&&e.add(t.section)}),Array.from(e)},[g,C,R]),X=(0,p.useMemo)(()=>$e?C.find(e=>String(e.id)===String(P)):null,[$e,C,P]),it=(e=`parents`)=>{M(e),U(``),G(``),I(null),L(``),F(``),qe(``),We(``),B(``),K(``),Xe(``),J(new Set),Ze(!1),k(!0)},at=(t,r)=>{t.stopPropagation(),n({title:e===`ar`?`حذف الإشعار`:`Delete Notification`,message:e===`ar`?`هل أنت متأكد من حذف هذا الإشعار نهائياً؟`:`Are you sure you want to permanently delete this notification?`,onConfirm:()=>{we(r)}})},ot=()=>{n({title:e===`ar`?`حذف جميع الإشعارات`:`Delete All Notifications`,message:e===`ar`?`هل أنت متأكد من حذف جميع الإشعارات نهائياً؟ هذا الإجراء لا يمكن التراجع عنه!`:`Are you sure you want to delete all notifications permanently? This action cannot be undone!`,onConfirm:()=>{Ee()}})},st=(e,t)=>{e.stopPropagation(),x({id:t.id,title:t.title,content:t.content})},ct=async e=>{if(e.preventDefault(),!b||S)return;let t=b.title.trim(),n=b.content.trim();if(!t||!n)return;ke(!0);let r=await Te(b.id,{title:t,content:n});ke(!1),r&&x(null)},lt=(t,n)=>{t.stopPropagation();let r=`${n.title}\n${n.content}`;navigator.clipboard.writeText(r),Be(n.id),h&&h(e===`ar`?`تم نسخ نص الإشعار بنجاح`:`Notification content copied`),setTimeout(()=>Be(null),2e3)},ut=t=>{t===`absence`?(U(e===`ar`?`تنبيه غياب وتأخر دراسي`:`Absence & Attendance Alert`),G(e===`ar`?`نود إحاطتكم بحضور ومواظبة الطالب/الطالبة، نرجو المتابعة الحثيثة والتواصل مع إدارة المدرسة لضمان التفوق.`:`We would like to inform you regarding student attendance. Please follow up with school administration.`)):t===`exam`?(U(e===`ar`?`إعلان جدول الاختبارات النهائية`:`Final Exam Schedule Announcement`),G(e===`ar`?`تم اعتماد ونشر جدول الاختبارات التقييمية. نرجو الحرص على مراجعة المقررات والالتزام بالحضور في المواعيد المحددة.`:`The evaluation exam schedule has been published. Please ensure thorough revision and timely attendance.`)):t===`parents_meeting`?(U(e===`ar`?`دعوة لاجتماع أولياء الأمور الدوري`:`Parents-Teachers Meeting Invitation`),G(e===`ar`?`يسر إدارة المدرسة دعوتكم لحضور الاجتماع الدوري لمناقشة المستوى الأكاديمي والتربوي لأبنائنا الطلاب يوم الخميس القادم.`:`You are cordially invited to attend the periodic parents meeting next Thursday.`)):t===`general_announcement`&&(U(e===`ar`?`تعميم إداري هام للجميع`:`Important School Announcement`),G(e===`ar`?`تود إدارة رياض ومدارس أنوار العلى الدولية تذكير جميع الطلاب وأولياء الأمور بالتعليمات والأنشطة القادمة.`:`Anwar Al-Ola Int. Model Schools would like to remind all students & parents of upcoming activities.`))},dt=t=>{if(t.preventDefault(),!H.trim()||!W.trim())return;if(j===`student`){if(Y){if(!R||!z||q.size===0){h&&(h(e===`ar`?`يرجى تحديد الصف والشعبة واختيار طالب واحد على الأقل`:`Please select grade, section and at least one student`),setTimeout(()=>h(``),4e3));return}}else if(!R||!z||!X){h&&(h(e===`ar`?`يرجى تحديد الصف ثم الشعبة ثم اسم الطالب قبل الإرسال`:`Please select grade, section and student before sending`),setTimeout(()=>h(``),4e3));return}}if(j===`teacher`&&!tt){h&&(h(e===`ar`?`يرجى اختيار المعلم قبل الإرسال`:`Please select a teacher before sending`),setTimeout(()=>h(``),4e3));return}let n=new Date().toISOString().replace(`T`,` `).substring(0,16),r={};if(j===`student`)if(Y){let e=Array.from(q).map(Number),t=C.find(t=>Number(t.id)===e[0]);r={studentIds:e,studentId:e[0],studentName:t?.name||``,studentNameEn:t?.nameEn||``,grade:`${R} - ${z}`}}else{let e=X;r={studentId:Number(e.id),studentName:e.name,studentNameEn:e.nameEn,grade:`${e.grade||R} - ${e.section||z}`}}else if(j===`class`){let e=(g||[]).find(e=>(e.name||`${e.grade} - ${e.section}`)===Qe);r={grade:Qe,classId:e?Number(e.numericId||String(e.id).replace(/\D/g,``)):null}}else if(j===`teacher`){let e=w.find(e=>String(e.id)===String(tt));r={teacherId:Number(tt),teacherName:e?e.name:null,teacherNameEn:e?e.nameEn:null}}let i={id:Date.now(),title:H,content:W,date:n,type:j,imageFile:He,...r},a=[];if(j===`student`){let t=X;if(t){let r=e===`ar`?`تنبيه خاص بخصوص ابنكم ${t.name}: ${H} - ${W}. رياض و مدارس انوار العلى.`:`Private alert for ${t.nameEn}: ${H} - ${W}. Riyadh & Anwar Al-Ola.`;a.push({id:Date.now(),studentId:t.id,recipient:t.phone,text:r,time:n.split(` `)[1],type:`present`})}}else j===`class`?C.filter(e=>e.grade===V).forEach((t,r)=>{let i=e===`ar`?`تعميم لصف ${V}: ${H} - ${W}.`:`Class announcement for ${V}: ${H} - ${W}.`;a.push({id:Date.now()+Math.random()+r,studentId:t.id,recipient:t.phone,text:i,time:n.split(` `)[1],type:`present`})}):j===`parents`&&C.forEach((t,r)=>{let i=e===`ar`?`إشعار عام من المدرسة لأولياء الأمور: ${H} - ${W}.`:`Broadcast Announcement to Parents: ${H} - ${W}.`;a.push({id:Date.now()+Math.random()+r,studentId:t.id,recipient:t.phone,text:i,time:n.split(` `)[1],type:`present`})});Se(i,a),k(!1),U(``),G(``),I(null),L(``),F(``),qe(``),We(``),B(``),K(``),Xe(``)},ft=(0,p.useCallback)(t=>t.type===`attendance`?{name:e===`ar`?`مشرف التحضير`:`Prep Supervisor`,key:`supervisor`}:{name:e===`ar`?`إدارة المدرسة`:`School Administration`,key:`admin`},[e]),pt=(0,p.useCallback)(t=>{if(!t)return``;try{let n=new Date(t.replace(` `,`T`));if(isNaN(n.getTime())&&(n=new Date(t)),isNaN(n.getTime()))return t;let r=n.getFullYear(),i=String(n.getMonth()+1).padStart(2,`0`),a=String(n.getDate()).padStart(2,`0`),o=n.getHours(),s=String(n.getMinutes()).padStart(2,`0`),ee=o>=12?e===`ar`?`م`:`PM`:e===`ar`?`ص`:`AM`;return o%=12,o||=12,`${r}-${i}-${a} ${String(o).padStart(2,`0`)}:${s} ${ee}`}catch{return t}},[e]),mt=(0,p.useCallback)(t=>{if(!t)return``;try{let n=new Date(t.replace(` `,`T`)),r=new Date-n,i=Math.floor(r/(1e3*60)),a=Math.floor(r/(1e3*60*60)),o=Math.floor(r/(1e3*60*60*24));return i<2?e===`ar`?`الآن`:`Just now`:i<60?e===`ar`?`منذ ${i} دقيقة`:`${i}m ago`:a<24?e===`ar`?`منذ ${a} ساعة`:`${a}h ago`:o===1?e===`ar`?`أمس`:`Yesterday`:o<7?e===`ar`?`منذ ${o} أيام`:`${o}d ago`:pt(t)}catch{return t}},[e,pt]),ht=(0,p.useCallback)(t=>{if(!t)return e===`ar`?`الصف الدراسي`:`Class`;let n=t.grade||t.class_name||t.className||t.grade_name||t.gradeName;if(n&&n!==`null`&&n!==`NULL`&&n!==`undefined`)return n;if(t.studentId){let e=C.find(e=>e.id===Number(t.studentId));if(e){let t=e.grade||e.class_name||e.grade_name;if(t&&t!==`null`&&t!==`NULL`&&t!==`undefined`)return t}}let r=`${t.title||``} ${t.content||``}`.match(/(?:للفصل|فصل|الصف)\s+([^\s:,.-]+(?:\s*[-–]\s*[^\s:,.-]+)?)/);return r&&r[1]&&!r[1].includes(`العام`)&&!r[1].includes(`ابنكم`)?r[1].trim():e===`ar`?`الصف الدراسي`:`Class`},[e,C]),gt=y.total||v.length,_t=(0,p.useMemo)(()=>v.filter(e=>e.type===`general`||e.type===`all_users`).length,[v]),vt=(0,p.useMemo)(()=>v.filter(e=>e.type===`parents`||e.type===`broadcast_parents`).length,[v]),yt=(0,p.useMemo)(()=>v.filter(e=>e.type===`teachers`||e.type===`broadcast_teachers`).length,[v]),bt=(0,p.useMemo)(()=>v.filter(e=>e.type===`class`||e.type===`student`||e.type===`private`||e.type===`teacher`).length,[v]),xt=(0,p.useCallback)(t=>{let n=t.type,r=ht(t);if(n===`general`||n===`all_users`)return e===`ar`?`جميع المستخدمين (معلمين وأولياء أمور)`:`All Users (Teachers & Parents)`;if(n===`parents`||n===`broadcast_parents`)return e===`ar`?`جميع أولياء الأمور`:`All Parents`;if(n===`teachers`||n===`broadcast_teachers`)return e===`ar`?`جميع المعلمين`:`All Teachers`;if(n===`class`)return e===`ar`?`الصف: ${r}`:`Class: ${r}`;if(n===`student`||n===`private`){let n=C.find(e=>String(e.id)===String(t.studentId)),r=t.studentName||(n?n.name||n.name_ar||n.name_en:null);return r?e===`ar`?`الطالب: ${r}`:`Student: ${r}`:t.studentId?e===`ar`?`الطالب (رقم #${t.studentId})`:`Student (#${t.studentId})`:e===`ar`?`طالب مخصص`:`Student`}if(n===`teacher`){let n=w.find(e=>String(e.id)===String(t.teacherId)),r=t.teacherName||(n?n.name||n.name_ar||n.name_en:null);return r?e===`ar`?`المعلم: ${r}`:`Teacher: ${r}`:t.teacherId?e===`ar`?`المعلم (رقم #${t.teacherId})`:`Teacher (#${t.teacherId})`:e===`ar`?`معلم مخصص`:`Teacher`}return e===`ar`?`عام`:`General`},[e,ht,C,w]),St=(0,p.useMemo)(()=>v.filter(e=>A&&e.date&&!e.date.substring(0,10).startsWith(A)?!1:D===`all_users`?e.type===`general`||e.type===`all_users`:D===`parents`?e.type===`parents`||e.type===`broadcast_parents`||e.type===`general`||e.type===`broadcast`:D===`teachers`?e.type===`teachers`||e.type===`broadcast_teachers`||e.type===`general`||e.type===`broadcast`:D===`classes`?e.type===`class`:D===`private`?e.type===`student`||e.type===`private`||e.type===`teacher`:!0),[v,A,D]);(0,p.useMemo)(()=>v.filter(e=>!e.isRead).length,[v]);let Ct=(t,n,r,i,a)=>{let o=t.type,s=ht(t);if(o===`general`||o===`parents`||o===`broadcast_parents`)return{label:e===`ar`?`تعميم عام لأولياء الأمور`:`All Parents Broadcast`,bgGlow:`rgba(30, 80, 142, 0.08)`,borderColor:`var(--color-primary-ui)`,textColor:`var(--color-primary-ui)`,icon:(0,m.jsx)(f,{size:16})};if(o===`class`||o===`assignment`||o===`homework`)return{label:e===`ar`?`الصف: ${s}`:`Class: ${s}`,bgGlow:`rgba(217, 119, 6, 0.08)`,borderColor:`#d97706`,textColor:`#b45309`,icon:(0,m.jsx)(u,{size:16})};if(o===`student`||o===`private`){let t=e===`ar`?n||`طالب مخصص`:r||n||`Private Student`;return{label:s!==`الصف الدراسي`&&s!==`Class`?e===`ar`?`طالب (${s}): ${t}`:`Student (${s}): ${t}`:e===`ar`?`طالب: ${t}`:`Student: ${t}`,bgGlow:`rgba(225, 29, 72, 0.08)`,borderColor:`#e11d48`,textColor:`#be123c`,icon:(0,m.jsx)(ie,{size:16})}}else if(o===`teachers`||o===`broadcast_teachers`)return{label:e===`ar`?`تعميم لجميع المعلمين`:`All Teachers Broadcast`,bgGlow:`rgba(16, 185, 129, 0.08)`,borderColor:`#10b981`,textColor:`#047857`,icon:(0,m.jsx)(f,{size:16})};else if(o===`teacher`){let t=e===`ar`?i||`معلم مخصص`:a||i||`Teacher`;return{label:e===`ar`?`المعلم: ${t}`:`Teacher: ${t}`,bgGlow:`rgba(15, 118, 110, 0.08)`,borderColor:`#0f766e`,textColor:`#0f766e`,icon:(0,m.jsx)(l,{size:16})}}return{label:(t.title&&t.title.includes(`واجب`)||t.content&&t.content.includes(`واجب`),e===`ar`?`الصف: ${s}`:`Class: ${s}`),bgGlow:`rgba(100, 116, 139, 0.08)`,borderColor:`#64748b`,textColor:`#475569`,icon:(0,m.jsx)(le,{size:16})}},Z=(Je||``).toLowerCase().trim(),Q=Array.isArray(C)?C.filter(e=>{if(!e||!R||!z||e.grade!==R||e.section!==z)return!1;if(!Z)return!0;let t=!!(e.name?.toString().toLowerCase().includes(Z)||e.nameEn?.toString().toLowerCase().includes(Z)),n=!!e.id?.toString().includes(Z),r=!!(e.student_number||e.studentNumber||e.academic_number||e.national_id||e.code||e.student_code||e.qrCode)?.toString().toLowerCase().includes(Z);return t||n||r}):[],$=(Ye||``).toLowerCase().trim(),wt=Array.isArray(w)?$?w.filter(e=>{if(!e)return!1;let t=!!(e.name?.toString().toLowerCase().includes($)||e.nameEn?.toString().toLowerCase().includes($)),n=!!e.id?.toString().includes($),r=!!(e.jobId||e.job_number||e.job_no)?.toString().toLowerCase().includes($);return t||n||r}):w:[];return(0,m.jsxs)(`div`,{className:`notif-command-center`,children:[(0,m.jsx)(`style`,{children:`
        .notif-command-center {
          display: flex;
          flex-direction: column;
          gap: 20px;
          animation: notifFadeIn 0.35s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @keyframes notifFadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }

        /* 1. Header Banner */
        .notif-banner-modern {
          background: linear-gradient(135deg, rgba(30, 80, 142, 0.06) 0%, var(--color-surface-alt) 100%);
          border: 1.5px solid rgba(30, 80, 142, 0.18);
          border-radius: 20px;
          padding: 18px 24px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.02);
        }

        .notif-banner-info-left {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .notif-banner-icon {
          width: 44px;
          height: 44px;
          border-radius: 14px;
          background: var(--gradient-brand);
          color: white;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 6px 16px rgba(30, 80, 142, 0.25);
          flex-shrink: 0;
        }

        .notif-banner-text h3 {
          font-size: 15px;
          font-weight: 800;
          color: var(--color-text-primary);
          margin: 0;
          line-height: 1.3;
        }

        .notif-banner-text p {
          font-size: 12.5px;
          color: var(--color-text-secondary);
          margin-top: 2px;
          margin-bottom: 0;
          font-weight: 500;
        }

        /* 2. KPI Stats Cards Grid */
        .notif-stats-grid {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 14px;
        }

        @media (max-width: 1200px) {
          .notif-stats-grid {
            grid-template-columns: repeat(3, 1fr);
          }
        }

        @media (max-width: 640px) {
          .notif-stats-grid {
            grid-template-columns: 1fr;
          }
        }

        .notif-stat-card {
          background: var(--color-surface-alt);
          border: 1.5px solid var(--color-border);
          border-radius: 20px;
          padding: 20px 22px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.02);
          position: relative;
          overflow: hidden;
        }

        .notif-stat-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.06);
          border-color: var(--color-primary-ui);
        }

        .notif-stat-content {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .notif-stat-number {
          font-size: 32px;
          font-weight: 900;
          color: var(--color-text-primary);
          line-height: 1;
          letter-spacing: -0.5px;
        }

        .notif-stat-label {
          font-size: 12.5px;
          font-weight: 700;
          color: var(--color-text-secondary);
          margin-top: 4px;
        }

        .notif-stat-icon-wrapper {
          width: 52px;
          height: 52px;
          border-radius: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.15);
          flex-shrink: 0;
        }

        /* 3. Control Toolbar */
        .notif-toolbar-container {
          background: var(--color-surface-alt);
          border: 1.5px solid var(--color-border);
          border-radius: 20px;
          padding: 14px 18px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .notif-toolbar-top-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .notif-search-box {
          position: relative;
          min-width: 280px;
          flex-grow: 1;
          max-width: 440px;
        }

        .notif-search-box input {
          width: 100%;
          padding: 10px 42px 10px 16px;
          border-radius: 12px;
          border: 1.5px solid var(--color-border);
          background: var(--color-surface);
          color: var(--color-text-primary);
          font-size: 13px;
          font-weight: 500;
          transition: all 0.2s ease;
        }

        body[dir="ltr"] .notif-search-box input {
          padding: 10px 16px 10px 42px;
        }

        .notif-search-box input:focus {
          border-color: var(--color-primary-ui);
          box-shadow: 0 0 0 3px rgba(30, 80, 142, 0.12);
          outline: none;
        }

        .notif-search-icon {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          right: 14px;
          color: var(--color-text-secondary);
        }

        body[dir="ltr"] .notif-search-icon {
          right: auto;
          left: 14px;
        }

        .notif-filter-chips {
          display: flex;
          align-items: center;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 2px;
        }

        .notif-chip-btn {
          border: 1.5px solid var(--color-border);
          background: var(--color-surface);
          color: var(--color-text-secondary);
          padding: 8px 16px;
          border-radius: 14px;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }

        .notif-chip-btn:hover {
          color: var(--color-text-primary);
          border-color: var(--color-primary-ui);
        }

        .notif-chip-btn.active {
          background: var(--color-primary-ui);
          color: white;
          border-color: var(--color-primary-ui);
          box-shadow: 0 4px 14px rgba(30, 80, 142, 0.25);
        }

        .notif-chip-counter {
          font-size: 10.5px;
          padding: 1px 7px;
          border-radius: 10px;
          background: rgba(0, 0, 0, 0.12);
          color: inherit;
        }

        /* 4. Notification Cards Feed */
        .notif-feed-list {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .notif-card-modern {
          background: var(--color-surface-alt);
          border: 1.5px solid var(--color-border);
          border-radius: 18px;
          padding: 20px 22px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
          position: relative;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.02);
        }

        .notif-card-modern.unread {
          background: linear-gradient(135deg, rgba(30, 80, 142, 0.04) 0%, var(--color-surface-alt) 100%);
          border-color: rgba(30, 80, 142, 0.35);
          box-shadow: 0 4px 18px rgba(30, 80, 142, 0.07);
        }

        .notif-card-modern:hover {
          transform: translateY(-2px);
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.06);
          border-color: rgba(30, 80, 142, 0.45);
        }

        .notif-card-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
        }

        .notif-card-title-area {
          display: flex;
          align-items: flex-start;
          gap: 14px;
        }

        .notif-card-avatar {
          width: 46px;
          height: 46px;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
        }

        .notif-card-title {
          font-size: 15.5px;
          font-weight: 800;
          color: var(--color-text-primary);
          line-height: 1.35;
          margin: 0;
        }

        .notif-card-meta {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 4px;
          flex-wrap: wrap;
        }

        .notif-card-body {
          font-size: 13.5px;
          line-height: 1.65;
          color: var(--color-text-secondary);
          font-weight: 500;
          white-space: pre-line;
          margin: 0;
        }

        .notif-card-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-top: 14px;
          border-top: 1px dashed var(--color-border);
          font-size: 12px;
          color: var(--color-text-secondary);
          font-weight: 600;
        }

        .notif-action-btn-group {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .notif-icon-btn {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          border: 1px solid var(--color-border);
          background: var(--color-surface);
          color: var(--color-text-secondary);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .notif-icon-btn:hover {
          color: var(--color-primary-ui);
          border-color: var(--color-primary-ui);
          background: rgba(30, 80, 142, 0.08);
        }

        .notif-icon-btn.danger:hover {
          color: #ef4444;
          border-color: #ef4444;
          background: rgba(239, 68, 68, 0.08);
        }

        /* Preset Chips Modal */
        .preset-templates-container {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 4px;
        }

        .preset-template-chip {
          padding: 7px 14px;
          border-radius: 12px;
          border: 1.5px solid var(--color-border);
          background: var(--color-surface);
          color: var(--color-text-primary);
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
          display: flex;
          align-items: center;
          gap: 6px;
          transition: all 0.15s ease;
        }

        .preset-template-chip:hover {
          background: rgba(30, 80, 142, 0.08);
          border-color: var(--color-primary-ui);
          color: var(--color-primary-ui);
        }
      `}),(0,m.jsxs)(`div`,{className:`notif-stats-grid`,children:[(0,m.jsxs)(`div`,{className:`notif-stat-card`,children:[(0,m.jsxs)(`div`,{className:`notif-stat-content`,children:[(0,m.jsx)(`span`,{className:`notif-stat-number`,children:gt}),(0,m.jsx)(`span`,{className:`notif-stat-label`,children:e===`ar`?`إجمالي الإشعارات`:`Total Notifications`})]}),(0,m.jsx)(`div`,{className:`notif-stat-icon-wrapper`,style:{background:`linear-gradient(135deg, #1e508e 0%, #103058 100%)`},children:(0,m.jsx)(le,{size:22})})]}),(0,m.jsxs)(`div`,{className:`notif-stat-card`,children:[(0,m.jsxs)(`div`,{className:`notif-stat-content`,children:[(0,m.jsx)(`span`,{className:`notif-stat-number`,children:_t}),(0,m.jsx)(`span`,{className:`notif-stat-label`,children:e===`ar`?`جميع المستخدمين`:`All Users`})]}),(0,m.jsx)(`div`,{className:`notif-stat-icon-wrapper`,style:{background:`linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)`},children:(0,m.jsx)(c,{size:22})})]}),(0,m.jsxs)(`div`,{className:`notif-stat-card`,children:[(0,m.jsxs)(`div`,{className:`notif-stat-content`,children:[(0,m.jsx)(`span`,{className:`notif-stat-number`,children:vt}),(0,m.jsx)(`span`,{className:`notif-stat-label`,children:e===`ar`?`تعاميم أولياء الأمور`:`Parents Broadcasts`})]}),(0,m.jsx)(`div`,{className:`notif-stat-icon-wrapper`,style:{background:`linear-gradient(135deg, #0284c7 0%, #0369a1 100%)`},children:(0,m.jsx)(f,{size:22})})]}),(0,m.jsxs)(`div`,{className:`notif-stat-card`,children:[(0,m.jsxs)(`div`,{className:`notif-stat-content`,children:[(0,m.jsx)(`span`,{className:`notif-stat-number`,children:yt}),(0,m.jsx)(`span`,{className:`notif-stat-label`,children:e===`ar`?`تعاميم المعلمين`:`Teachers Broadcasts`})]}),(0,m.jsx)(`div`,{className:`notif-stat-icon-wrapper`,style:{background:`linear-gradient(135deg, #10b981 0%, #047857 100%)`},children:(0,m.jsx)(l,{size:22})})]}),(0,m.jsxs)(`div`,{className:`notif-stat-card`,children:[(0,m.jsxs)(`div`,{className:`notif-stat-content`,children:[(0,m.jsx)(`span`,{className:`notif-stat-number`,children:bt}),(0,m.jsx)(`span`,{className:`notif-stat-label`,children:e===`ar`?`الفصول والتنبيهات الفردية`:`Classes & Private`})]}),(0,m.jsx)(`div`,{className:`notif-stat-icon-wrapper`,style:{background:`linear-gradient(135deg, #d97706 0%, #b45309 100%)`},children:(0,m.jsx)(u,{size:22})})]})]}),(0,m.jsxs)(`div`,{className:`notif-toolbar-container no-print`,children:[(0,m.jsxs)(`div`,{className:`notif-toolbar-top-row`,children:[(0,m.jsxs)(`div`,{className:`notif-search-box`,children:[(0,m.jsx)(s,{size:16,className:`notif-search-icon`}),(0,m.jsx)(`input`,{type:`text`,placeholder:e===`ar`?`البحث في سجل الإشعارات المرسلة...`:`Search notifications history...`,value:T||``,onChange:e=>Fe(e.target.value)})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:`10px`,flexWrap:`wrap`},children:[(0,m.jsxs)(`div`,{style:{position:`relative`,display:`flex`,alignItems:`center`,gap:`6px`},children:[(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:`6px`,backgroundColor:`var(--color-surface)`,border:`1.5px solid var(--color-border)`,borderRadius:`12px`,padding:`0 10px`,height:`42px`},children:[(0,m.jsx)(o,{size:15,style:{color:`var(--color-primary-ui)`}}),(0,m.jsx)(oe,{size:15,style:{color:`var(--color-text-secondary)`}}),(0,m.jsx)(`input`,{type:`date`,style:{border:`none`,background:`transparent`,color:`var(--color-text-primary)`,fontSize:`12.5px`,fontWeight:`600`,outline:`none`,fontFamily:`inherit`},value:A,onChange:e=>{Re(e.target.value),E(1)},title:e===`ar`?`تصفية حسب التاريخ`:`Filter by Date`})]}),[{key:`today`,label:e===`ar`?`اليوم`:`Today`,title:e===`ar`?`إشعارات اليوم فقط`:`Today's notifications only`,active:A===Ie(),value:Ie()},{key:`all-days`,label:e===`ar`?`كل الأيام`:`All days`,title:e===`ar`?`الإشعارات المرسلة في كل الأيام`:`Notifications from all days`,active:A===``,value:``}].map(e=>(0,m.jsx)(`button`,{type:`button`,"aria-pressed":e.active,onClick:()=>{Re(e.value),E(1)},title:e.title,style:{height:`42px`,padding:`0 14px`,borderRadius:`12px`,border:e.active?`1.5px solid var(--color-primary-ui)`:`1.5px solid var(--color-border)`,background:e.active?`var(--color-primary-ui)`:`var(--color-surface)`,color:e.active?`#fff`:`var(--color-text-secondary)`,fontSize:`12px`,fontWeight:`800`,cursor:`pointer`,whiteSpace:`nowrap`},children:e.label},e.key))]}),d(`communications`,`delete`)&&v.length>0&&(0,m.jsxs)(`button`,{onClick:ot,style:{height:`42px`,padding:`0 16px`,borderRadius:`12px`,border:`1.5px solid rgba(239, 68, 68, 0.3)`,backgroundColor:`rgba(239, 68, 68, 0.06)`,color:`#ef4444`,fontSize:`12.5px`,fontWeight:`800`,cursor:`pointer`,display:`flex`,alignItems:`center`,gap:`6px`},children:[(0,m.jsx)(pe,{size:15}),(0,m.jsx)(`span`,{children:e===`ar`?`حذف الكل`:`Delete All`})]}),d(`communications`,`create`)&&(0,m.jsxs)(`button`,{onClick:()=>it(`parents`),style:{height:`42px`,padding:`0 20px`,borderRadius:`12px`,fontSize:`13px`,fontWeight:`800`,border:`none`,background:`var(--gradient-brand)`,color:`white`,cursor:`pointer`,display:`flex`,alignItems:`center`,gap:`8px`,boxShadow:`0 6px 18px rgba(30, 80, 142, 0.28)`},children:[(0,m.jsx)(re,{size:18,strokeWidth:2.5}),(0,m.jsx)(`span`,{children:e===`ar`?`إنشاء إشعار فوري`:`Compose Alert`})]})]})]}),(0,m.jsxs)(`div`,{className:`notif-filter-chips`,children:[(0,m.jsxs)(`button`,{onClick:()=>{O(`all`),E(1)},className:`notif-chip-btn ${D===`all`?`active`:``}`,children:[(0,m.jsx)(`span`,{children:e===`ar`?`الكل`:`All`}),(0,m.jsx)(`span`,{className:`notif-chip-counter`,children:v.length})]}),(0,m.jsxs)(`button`,{onClick:()=>{O(`all_users`),E(1)},className:`notif-chip-btn ${D===`all_users`?`active`:``}`,children:[(0,m.jsx)(c,{size:14}),(0,m.jsx)(`span`,{children:e===`ar`?`جميع المستخدمين`:`All Users`})]}),(0,m.jsxs)(`button`,{onClick:()=>{O(`parents`),E(1)},className:`notif-chip-btn ${D===`parents`?`active`:``}`,children:[(0,m.jsx)(f,{size:14}),(0,m.jsx)(`span`,{children:e===`ar`?`أولياء الأمور`:`Parents`})]}),(0,m.jsxs)(`button`,{onClick:()=>{O(`classes`),E(1)},className:`notif-chip-btn ${D===`classes`?`active`:``}`,children:[(0,m.jsx)(u,{size:14}),(0,m.jsx)(`span`,{children:e===`ar`?`الصفوف`:`Classes`})]}),(0,m.jsxs)(`button`,{onClick:()=>{O(`teachers`),E(1)},className:`notif-chip-btn ${D===`teachers`?`active`:``}`,children:[(0,m.jsx)(l,{size:14}),(0,m.jsx)(`span`,{children:e===`ar`?`المعلمون`:`Teachers`})]}),(0,m.jsxs)(`button`,{onClick:()=>{O(`private`),E(1)},className:`notif-chip-btn ${D===`private`?`active`:``}`,children:[(0,m.jsx)(ie,{size:14}),(0,m.jsx)(`span`,{children:e===`ar`?`إشعار خاص`:`Private Alerts`})]})]})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,justifyContent:`space-between`,margin:`4px 0 -8px 0`},children:[(0,m.jsxs)(`h4`,{style:{fontSize:`15px`,fontWeight:`800`,color:`var(--color-text-primary)`,margin:0,display:`flex`,alignItems:`center`,gap:`8px`},children:[(0,m.jsx)(be,{size:18,style:{color:`var(--color-primary-ui)`}}),(0,m.jsx)(`span`,{children:e===`ar`?`سجل الإرسال التاريخي`:`Historical Dispatch Log`})]}),(0,m.jsxs)(`span`,{style:{fontSize:`12px`,fontWeight:`800`,background:`var(--color-surface-alt)`,border:`1px solid var(--color-border)`,padding:`2px 10px`,borderRadius:`12px`,color:`var(--color-text-secondary)`},children:[St.length,` `,e===`ar`?`إشعار`:`alerts`]})]}),Oe?(0,m.jsx)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`12px`},children:[1,2,3].map(e=>(0,m.jsx)(`div`,{style:{height:`110px`,borderRadius:`18px`,backgroundColor:`var(--color-surface-alt)`,border:`1.5px solid var(--color-border)`,opacity:.6,animation:`pulse 1.5s infinite ease-in-out`}},e))}):St.length>0?(0,m.jsxs)(`div`,{className:`notif-feed-list`,children:[St.map(e=>Tt(e)),(0,m.jsx)(`div`,{className:`no-print`,style:{marginTop:`var(--space-md)`},children:(0,m.jsx)(i,{page:Me,lastPage:y.lastPage,total:y.total,from:y.from,to:y.to,perPage:Ne,onPageChange:E,onPerPageChange:Pe,loading:Oe,lang:e})})]}):(0,m.jsxs)(`div`,{style:{padding:`60px 24px`,textAlign:`center`,backgroundColor:`var(--color-surface-alt)`,borderRadius:`24px`,border:`1.5px dashed var(--color-border)`,display:`flex`,flexDirection:`column`,alignItems:`center`,justifyContent:`center`,gap:`12px`},children:[(0,m.jsx)(`div`,{style:{width:`64px`,height:`64px`,borderRadius:`20px`,backgroundColor:`rgba(30, 80, 142, 0.08)`,color:`var(--color-primary-ui)`,display:`flex`,alignItems:`center`,justifyContent:`center`},children:(0,m.jsx)(le,{size:32})}),(0,m.jsx)(`h3`,{style:{fontSize:`16px`,fontWeight:`800`,color:`var(--color-text-primary)`,margin:0},children:T?e===`ar`?`لا توجد نتائج تطابق كلمة البحث`:`No notifications match search`:e===`ar`?`لا توجد إشعارات مسجلة في هذا التبويب`:`No notifications found in this tab`}),(0,m.jsx)(`p`,{style:{fontSize:`13px`,color:`var(--color-text-secondary)`,margin:0,maxWidth:`400px`,lineHeight:1.5},children:e===`ar`?`يمكنك التبديل بين التبويبات أو النقر على "إنشاء إشعار فوري" لإرسال تنبيه جديد.`:`Switch tabs or click "Compose Alert" to broadcast a new notification.`}),d(`communications`,`create`)&&(0,m.jsxs)(`button`,{onClick:()=>{let e=`parents`;D===`all_users`?e=`all_users`:D===`parents`?e=`parents`:D===`classes`?e=`class`:D===`teachers`?e=`teachers`:D===`private`&&(e=`student`),it(e),e===`class`&&_.length>0&&!V&&Ge(_[0])},style:{marginTop:`8px`,height:`38px`,padding:`0 18px`,borderRadius:`10px`,fontSize:`12.5px`,fontWeight:`800`,border:`none`,backgroundColor:`var(--color-primary-ui)`,color:`white`,cursor:`pointer`,display:`flex`,alignItems:`center`,gap:`6px`},children:[(0,m.jsx)(re,{size:16}),(0,m.jsx)(`span`,{children:e===`ar`?`إنشاء إشعار جديد الآن`:`Compose Alert Now`})]})]}),Le&&(0,m.jsx)(`div`,{className:`modal-overlay no-print`,style:{backdropFilter:`blur(8px)`},children:(0,m.jsxs)(`div`,{className:`modal-container`,style:{maxWidth:`640px`,borderRadius:`24px`,overflow:`hidden`},children:[(0,m.jsxs)(`header`,{className:`modal-header`,style:{padding:`20px 24px`,borderBottom:`1px solid var(--color-border)`},children:[(0,m.jsxs)(`h3`,{className:`modal-title`,style:{fontSize:`16px`,fontWeight:`800`,display:`flex`,alignItems:`center`,gap:`8px`},children:[(0,m.jsx)(ee,{size:18,style:{color:`var(--color-primary-ui)`}}),(0,m.jsx)(`span`,{children:e===`ar`?`إرسال ونشر إشعار فوري جديد`:`Compose Instant Announcement`})]}),(0,m.jsx)(`button`,{className:`modal-close-btn`,type:`button`,onClick:()=>k(!1),style:{background:`#ef4444`,color:`white`,width:`32px`,height:`32px`,borderRadius:`50%`,display:`flex`,alignItems:`center`,justifyContent:`center`,border:`none`,cursor:`pointer`,transition:`background 0.2s`},onMouseEnter:e=>e.currentTarget.style.background=`#dc2626`,onMouseLeave:e=>e.currentTarget.style.background=`#ef4444`,children:(0,m.jsx)(fe,{size:16})})]}),(0,m.jsxs)(`form`,{onSubmit:dt,children:[(0,m.jsxs)(`div`,{className:`modal-body`,style:{padding:`20px 24px`,display:`flex`,flexDirection:`column`,gap:`16px`},children:[(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`6px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`12px`,fontWeight:`800`,color:`var(--color-primary-ui)`,display:`flex`,alignItems:`center`,gap:`6px`},children:[(0,m.jsx)(c,{size:14}),(0,m.jsx)(`span`,{children:e===`ar`?`قوالب جاهزة بنقرة واحدة:`:`Quick Presets:`})]}),(0,m.jsxs)(`div`,{className:`preset-templates-container`,children:[(0,m.jsxs)(`button`,{type:`button`,className:`preset-template-chip`,onClick:()=>ut(`general_announcement`),children:[(0,m.jsx)(de,{size:13,style:{color:`var(--color-primary-ui)`}}),(0,m.jsx)(`span`,{children:e===`ar`?`تعميم إداري`:`General Notice`})]}),(0,m.jsxs)(`button`,{type:`button`,className:`preset-template-chip`,onClick:()=>ut(`exam`),children:[(0,m.jsx)(oe,{size:13,style:{color:`#0284c7`}}),(0,m.jsx)(`span`,{children:e===`ar`?`جدول الاختبارات`:`Exam Schedule`})]}),(0,m.jsxs)(`button`,{type:`button`,className:`preset-template-chip`,onClick:()=>ut(`parents_meeting`),children:[(0,m.jsx)(f,{size:13,style:{color:`#8b5cf6`}}),(0,m.jsx)(`span`,{children:e===`ar`?`اجتماع أولياء الأمور`:`Parents Meeting`})]}),(0,m.jsxs)(`button`,{type:`button`,className:`preset-template-chip`,onClick:()=>ut(`absence`),children:[(0,m.jsx)(se,{size:13,style:{color:`#d97706`}}),(0,m.jsx)(`span`,{children:e===`ar`?`تنبيه مواظبة`:`Attendance Alert`})]})]})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`8px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`12px`,fontWeight:`800`,color:`var(--color-text-primary)`},children:[`🎯`,` `,e===`ar`?`اختر الفئة المستهدفة:`:`Select Target Audience:`]}),(0,m.jsxs)(`div`,{style:{display:`grid`,gridTemplateColumns:`repeat(auto-fill, minmax(150px, 1fr))`,gap:`10px`},children:[(0,m.jsxs)(`div`,{onClick:()=>M(`all_users`),style:{padding:`10px 8px`,borderRadius:`12px`,border:j===`all_users`?`2px solid var(--color-primary-ui)`:`1px solid var(--color-border)`,background:j===`all_users`?`rgba(30, 80, 142, 0.08)`:`var(--color-surface)`,color:j===`all_users`?`var(--color-primary-ui)`:`var(--color-text-primary)`,cursor:`pointer`,textAlign:`center`,fontSize:`11.5px`,fontWeight:`700`},children:[(0,m.jsx)(c,{size:18,style:{margin:`0 auto 4px auto`,display:`block`}}),(0,m.jsx)(`span`,{children:e===`ar`?`جميع المستخدمين`:`All Users`})]}),(0,m.jsxs)(`div`,{onClick:()=>M(`parents`),style:{padding:`10px 8px`,borderRadius:`12px`,border:j===`parents`?`2px solid var(--color-primary-ui)`:`1px solid var(--color-border)`,background:j===`parents`?`rgba(30, 80, 142, 0.08)`:`var(--color-surface)`,color:j===`parents`?`var(--color-primary-ui)`:`var(--color-text-primary)`,cursor:`pointer`,textAlign:`center`,fontSize:`11.5px`,fontWeight:`700`},children:[(0,m.jsx)(f,{size:18,style:{margin:`0 auto 4px auto`,display:`block`}}),(0,m.jsx)(`span`,{children:t.targetAllParents})]}),(0,m.jsxs)(`div`,{onClick:()=>{M(`class`),_.length>0&&!V&&Ge(_[0])},style:{padding:`10px 8px`,borderRadius:`12px`,border:j===`class`?`2px solid var(--color-primary-ui)`:`1px solid var(--color-border)`,background:j===`class`?`rgba(30, 80, 142, 0.08)`:`var(--color-surface)`,color:j===`class`?`var(--color-primary-ui)`:`var(--color-text-primary)`,cursor:`pointer`,textAlign:`center`,fontSize:`11.5px`,fontWeight:`700`},children:[(0,m.jsx)(u,{size:18,style:{margin:`0 auto 4px auto`,display:`block`}}),(0,m.jsx)(`span`,{children:t.targetByClass})]}),(0,m.jsxs)(`div`,{onClick:()=>{M(`student`)},style:{padding:`10px 8px`,borderRadius:`12px`,border:j===`student`?`2px solid var(--color-primary-ui)`:`1px solid var(--color-border)`,background:j===`student`?`rgba(30, 80, 142, 0.08)`:`var(--color-surface)`,color:j===`student`?`var(--color-primary-ui)`:`var(--color-text-primary)`,cursor:`pointer`,textAlign:`center`,fontSize:`11.5px`,fontWeight:`700`},children:[(0,m.jsx)(ie,{size:18,style:{margin:`0 auto 4px auto`,display:`block`}}),(0,m.jsx)(`span`,{children:t.targetByStudent})]}),(0,m.jsxs)(`div`,{onClick:()=>M(`teachers`),style:{padding:`10px 8px`,borderRadius:`12px`,border:j===`teachers`?`2px solid var(--color-primary-ui)`:`1px solid var(--color-border)`,background:j===`teachers`?`rgba(30, 80, 142, 0.08)`:`var(--color-surface)`,color:j===`teachers`?`var(--color-primary-ui)`:`var(--color-text-primary)`,cursor:`pointer`,textAlign:`center`,fontSize:`11.5px`,fontWeight:`700`},children:[(0,m.jsx)(f,{size:18,style:{margin:`0 auto 4px auto`,display:`block`}}),(0,m.jsx)(`span`,{children:t.targetAllTeachers})]}),(0,m.jsxs)(`div`,{onClick:()=>{M(`teacher`)},style:{padding:`10px 8px`,borderRadius:`12px`,border:j===`teacher`?`2px solid var(--color-primary-ui)`:`1px solid var(--color-border)`,background:j===`teacher`?`rgba(30, 80, 142, 0.08)`:`var(--color-surface)`,color:j===`teacher`?`var(--color-primary-ui)`:`var(--color-text-primary)`,cursor:`pointer`,textAlign:`center`,fontSize:`11.5px`,fontWeight:`700`},children:[(0,m.jsx)(l,{size:18,style:{margin:`0 auto 4px auto`,display:`block`}}),(0,m.jsx)(`span`,{children:e===`ar`?`حسب المعلم`:`By Teacher`})]})]})]}),j===`student`&&(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`10px`,padding:`14px`,borderRadius:`14px`,border:`1.5px solid var(--color-border)`,background:`var(--color-surface-alt)`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`12px`,fontWeight:`800`},children:[`🎯`,` `,e===`ar`?`تحديد الطالب بدقة (الصف ← الشعبة ← الاسم):`:`Pick the exact student (Grade → Section → Name):`]}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`4px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`11.5px`,fontWeight:`700`},children:[`1️⃣ `,e===`ar`?`الصف الدراسي`:`Grade`]}),(0,m.jsxs)(`select`,{value:R,onChange:e=>{We(e.target.value),B(``),F(``),K(``)},className:`text-field`,required:!0,style:{minHeight:`42px`,fontSize:`13.5px`,padding:`0 12px`,boxSizing:`border-box`,lineHeight:`normal`},children:[(0,m.jsx)(`option`,{value:``,children:e===`ar`?`-- اختر الصف --`:`-- Select grade --`}),nt.map(e=>(0,m.jsx)(`option`,{value:e,children:e},e))]})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`4px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`11.5px`,fontWeight:`700`},children:[`2️⃣ `,e===`ar`?`الشعبة`:`Section`]}),(0,m.jsxs)(`select`,{value:z,onChange:e=>{B(e.target.value),F(``),K(``)},disabled:!R,className:`text-field`,required:!0,style:{minHeight:`42px`,fontSize:`13.5px`,padding:`0 12px`,boxSizing:`border-box`,lineHeight:`normal`},children:[(0,m.jsx)(`option`,{value:``,children:e===`ar`?`-- اختر الشعبة --`:`-- Select section --`}),rt.map(e=>(0,m.jsx)(`option`,{value:e,children:e},e))]})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`6px`},children:[(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,justifyContent:`space-between`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`11.5px`,fontWeight:`700`},children:[`3️⃣ 🔍 `,t.selectStudent]}),(0,m.jsx)(`button`,{type:`button`,onClick:()=>{Ze(e=>!e),J(new Set)},disabled:!R||!z,style:{background:Y?`#0284c7`:`#f1f5f9`,color:Y?`#ffffff`:`#475569`,border:`1px solid ${Y?`#0284c7`:`#cbd5e1`}`,padding:`3px 8px`,borderRadius:`6px`,fontSize:`11px`,fontWeight:700,cursor:!R||!z?`not-allowed`:`pointer`,display:`inline-flex`,alignItems:`center`,gap:`4px`},children:(0,m.jsx)(`span`,{children:Y?`☑️ نمط التحديد المتعدد (نشط)`:`➕ تحديد أكثر من طالب`})})]}),(0,m.jsx)(`input`,{type:`text`,placeholder:e===`ar`?`ابحث باسم الطالب أو الرقم الأكاديمي داخل الشعبة المحددة...`:`Search by student name or ID inside the selected section...`,value:Je,onChange:e=>K(e.target.value),disabled:!R||!z,className:`text-field`,style:{height:`36px`,fontSize:`12px`,padding:`0 10px`}}),Y?(0,m.jsxs)(`div`,{style:{border:`1px solid #cbd5e1`,borderRadius:`8px`,background:`#ffffff`,padding:`8px`,display:`flex`,flexDirection:`column`,gap:`6px`},children:[(0,m.jsxs)(`div`,{style:{display:`flex`,justifyContent:`space-between`,alignItems:`center`,borderBottom:`1px solid #f1f5f9`,paddingBottom:`6px`},children:[(0,m.jsxs)(`div`,{style:{display:`flex`,gap:`6px`},children:[(0,m.jsx)(`button`,{type:`button`,onClick:()=>{J(new Set(Q.map(e=>Number(e.id))))},style:{fontSize:`11px`,padding:`2px 8px`,borderRadius:`4px`,border:`1px solid #94a3b8`,background:`#f8fafc`,cursor:`pointer`,fontWeight:600},children:e===`ar`?`تحديد الكل`:`Select All`}),(0,m.jsx)(`button`,{type:`button`,onClick:()=>J(new Set),style:{fontSize:`11px`,padding:`2px 8px`,borderRadius:`4px`,border:`1px solid #94a3b8`,background:`#f8fafc`,cursor:`pointer`,fontWeight:600},children:e===`ar`?`إلغاء التحديد`:`Deselect All`})]}),(0,m.jsx)(`span`,{style:{fontSize:`11.5px`,fontWeight:700,color:`#0284c7`},children:e===`ar`?`تم تحديد (${q.size}) طالباً`:`Selected (${q.size})`})]}),(0,m.jsx)(`div`,{style:{maxHeight:`160px`,overflowY:`auto`,display:`flex`,flexDirection:`column`,gap:`4px`},children:Q.length===0?(0,m.jsx)(`div`,{style:{fontSize:`12px`,color:`#64748b`,padding:`8px`,textAlign:`center`},children:e===`ar`?`لا يوجد طلاب في هذه الشعبة`:`No students in this section`}):Q.map(t=>{let n=q.has(Number(t.id));return(0,m.jsxs)(`label`,{style:{display:`flex`,alignItems:`center`,gap:`8px`,padding:`4px 8px`,borderRadius:`6px`,background:n?`#f0f9ff`:`transparent`,cursor:`pointer`,fontSize:`12.5px`},children:[(0,m.jsx)(`input`,{type:`checkbox`,checked:n,onChange:e=>{let n=new Set(q);e.target.checked?n.add(Number(t.id)):n.delete(Number(t.id)),J(n)}}),(0,m.jsx)(`span`,{style:{fontWeight:n?700:500},children:e===`ar`?t.name:t.nameEn||t.name}),t.academic_number&&(0,m.jsxs)(`span`,{style:{fontSize:`11px`,color:`#94a3b8`},children:[`(`,t.academic_number,`)`]})]},t.id)})})]}):(0,m.jsxs)(`select`,{value:et,onChange:e=>F(e.target.value),disabled:!R||!z,className:`text-field`,required:!0,style:{minHeight:`45px`,fontSize:`14px`,padding:`0 12px`,boxSizing:`border-box`,lineHeight:`normal`},children:[(0,m.jsx)(`option`,{value:``,children:!R||!z?e===`ar`?`-- حدد الصف والشعبة أولاً --`:`-- Select grade & section first --`:Q.length===0?e===`ar`?`-- لا يوجد طلاب مطابقون --`:`-- No matching students --`:e===`ar`?`-- اختر الطالب --`:`-- Select student --`}),Q.map(t=>(0,m.jsxs)(`option`,{value:t.id,children:[e===`ar`?t.name:t.nameEn||t.name,` — `,t.grade,` -`,` `,t.section]},t.id))]})]}),Y?q.size>0?(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:`8px`,padding:`10px 12px`,borderRadius:`10px`,background:`rgba(16, 185, 129, 0.08)`,border:`1.5px solid rgba(16, 185, 129, 0.35)`,fontSize:`12.5px`,fontWeight:`700`,color:`#047857`,flexWrap:`wrap`},children:[(0,m.jsx)(ae,{size:16}),(0,m.jsx)(`span`,{children:e===`ar`?`سيصل الإشعار إلى أولياء أمور (${q.size}) طالباً محددين في شعبة:`:`The notification will be sent to parents of (${q.size}) students in:`}),(0,m.jsxs)(`strong`,{children:[R,` - `,z]})]}):(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:`8px`,padding:`10px 12px`,borderRadius:`10px`,background:`rgba(217, 119, 6, 0.08)`,border:`1.5px solid rgba(217, 119, 6, 0.35)`,fontSize:`12px`,fontWeight:`700`,color:`#b45309`},children:[(0,m.jsx)(se,{size:16}),(0,m.jsx)(`span`,{children:e===`ar`?`حدد طالباً واحداً على الأقل من قائمة الطلاب أعلاه قبل الإرسال.`:`Select at least one student from the list above before sending.`})]}):X?(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:`8px`,padding:`10px 12px`,borderRadius:`10px`,background:`rgba(16, 185, 129, 0.08)`,border:`1.5px solid rgba(16, 185, 129, 0.35)`,fontSize:`12.5px`,fontWeight:`700`,color:`#047857`,flexWrap:`wrap`},children:[(0,m.jsx)(ae,{size:16}),(0,m.jsx)(`span`,{children:e===`ar`?`سيصل الإشعار إلى ولي أمر الطالب:`:`The notification will be sent to the parent of:`}),(0,m.jsx)(`strong`,{children:e===`ar`?X.name:X.nameEn||X.name}),(0,m.jsxs)(`span`,{children:[`(`,X.grade,` - `,X.section,`)`]})]}):(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:`8px`,padding:`10px 12px`,borderRadius:`10px`,background:`rgba(217, 119, 6, 0.08)`,border:`1.5px solid rgba(217, 119, 6, 0.35)`,fontSize:`12px`,fontWeight:`700`,color:`#b45309`},children:[(0,m.jsx)(se,{size:16}),(0,m.jsx)(`span`,{children:e===`ar`?`لم يتم تحديد الطالب بعد — اختر الصف ثم الشعبة ثم الاسم قبل كتابة الإشعار.`:`No student selected yet — choose grade, section, then name before composing.`})]})]}),j===`class`&&(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`6px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`11.5px`,fontWeight:`700`},children:[`🏫 `,t.selectClass]}),(0,m.jsx)(`select`,{value:Qe,onChange:e=>Ge(e.target.value),className:`text-field`,style:{minHeight:`45px`,fontSize:`14px`,padding:`0 12px`,boxSizing:`border-box`,lineHeight:`normal`},children:N.map(e=>(0,m.jsx)(`option`,{value:e,children:e},e))})]}),j===`teacher`&&(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`6px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`11.5px`,fontWeight:`700`},children:[`🔍 `,e===`ar`?`إختيار المعلم`:`Select Teacher`]}),(0,m.jsx)(`input`,{type:`text`,placeholder:e===`ar`?`ابحث باسم المعلم أو الرقم الوظيفي...`:`Search by teacher name or Job ID...`,value:Ye,onChange:e=>Xe(e.target.value),className:`text-field`,style:{height:`36px`,fontSize:`12px`,padding:`0 10px`}}),(0,m.jsxs)(`select`,{value:tt,onChange:e=>qe(e.target.value),required:!0,className:`text-field`,style:{minHeight:`45px`,fontSize:`14px`,padding:`0 12px`,boxSizing:`border-box`,lineHeight:`normal`},children:[(0,m.jsx)(`option`,{value:``,children:e===`ar`?`-- اختر المعلم --`:`-- Select teacher --`}),wt.map(t=>(0,m.jsx)(`option`,{value:t.id,children:e===`ar`?t.name:t.nameEn||t.name},t.id))]})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`4px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`12px`,fontWeight:`800`,color:`var(--color-text-primary)`},children:[`📝 `,t.notificationTitleLabel]}),(0,m.jsx)(`input`,{type:`text`,value:H,onChange:e=>U(e.target.value),placeholder:e===`ar`?`عنوان الإشعار...`:`Notification title...`,className:`text-field`,style:{height:`38px`,fontSize:`12px`,padding:`0 12px`},required:!0})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`4px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`12px`,fontWeight:`800`,color:`var(--color-text-primary)`},children:[`💬 `,t.notificationContentLabel]}),(0,m.jsx)(`textarea`,{value:W,onChange:e=>G(e.target.value),placeholder:e===`ar`?`محتوى وتفاصيل البلاغ...`:`Notification content...`,className:`text-field`,style:{minHeight:`90px`,fontSize:`12px`,padding:`10px 12px`,resize:`vertical`},required:!0})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`6px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`12px`,fontWeight:`800`,color:`var(--color-text-primary)`},children:[`📷 `,e===`ar`?`إرفاق صورة مع الإشعار (اختياري)`:`Attach Image (Optional)`]}),(0,m.jsx)(`input`,{type:`file`,accept:`image/*`,onChange:e=>{let t=e.target.files?.[0]||null;if(I(t),t){let e=new FileReader;e.onload=()=>L(String(e.result||``)),e.readAsDataURL(t)}else L(``)},className:`text-field`,style:{padding:`6px 10px`,fontSize:`12px`}}),Ue&&(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:`10px`,marginTop:`4px`,padding:`6px`,borderRadius:`8px`,border:`1px solid var(--color-border)`,background:`var(--color-surface)`},children:[(0,m.jsx)(`img`,{src:Ue,alt:`معاينة الصورة`,style:{width:`64px`,height:`64px`,objectFit:`cover`,borderRadius:`6px`}}),(0,m.jsx)(`span`,{style:{fontSize:`12px`,flex:1,overflow:`hidden`,textOverflow:`ellipsis`},children:He?.name}),(0,m.jsxs)(`button`,{type:`button`,onClick:()=>{I(null),L(``)},style:{border:`1px solid #fecaca`,background:`#fef2f2`,color:`#dc2626`,borderRadius:`6px`,padding:`4px 8px`,cursor:`pointer`,fontSize:`11px`,fontWeight:700},children:[`✕ `,e===`ar`?`إزالة`:`Remove`]})]})]})]}),(0,m.jsxs)(`footer`,{className:`modal-footer`,style:{padding:`14px 24px`,borderTop:`1px solid var(--color-border)`,display:`flex`,justifyContent:`flex-end`,gap:`10px`},children:[(0,m.jsx)(`button`,{type:`button`,className:`btn-elevated`,onClick:()=>k(!1),style:{height:`36px`,padding:`0 16px`,borderRadius:`8px`,fontSize:`12px`,cursor:`pointer`},children:t.cancel}),(0,m.jsxs)(`button`,{type:`submit`,style:{height:`36px`,padding:`0 20px`,borderRadius:`8px`,fontSize:`12px`,fontWeight:`800`,background:`var(--gradient-brand)`,color:`white`,border:`none`,cursor:`pointer`,display:`flex`,alignItems:`center`,gap:`6px`},children:[(0,m.jsx)(ee,{size:14}),(0,m.jsx)(`span`,{children:e===`ar`?`إرسال ونشر الآن`:`Broadcast Now`})]})]})]})]})}),b&&(0,m.jsx)(`div`,{className:`modal-overlay no-print`,style:{backdropFilter:`blur(8px)`},children:(0,m.jsxs)(`div`,{className:`modal-container`,style:{maxWidth:`560px`,borderRadius:`24px`,overflow:`hidden`},children:[(0,m.jsx)(`header`,{className:`modal-header`,style:{padding:`20px 24px`,borderBottom:`1px solid var(--color-border)`},children:(0,m.jsxs)(`h3`,{className:`modal-title`,style:{fontSize:`16px`,fontWeight:`800`,display:`flex`,alignItems:`center`,gap:`8px`},children:[(0,m.jsx)(ye,{size:18,style:{color:`var(--color-primary-ui)`}}),(0,m.jsx)(`span`,{children:e===`ar`?`تعديل الإشعار`:`Edit notification`})]})}),(0,m.jsxs)(`form`,{onSubmit:ct,children:[(0,m.jsxs)(`div`,{style:{padding:`18px 24px`,display:`flex`,flexDirection:`column`,gap:`12px`},children:[(0,m.jsx)(`p`,{style:{fontSize:`12px`,color:`var(--color-text-secondary)`,margin:0},children:e===`ar`?`سيصل التعديل لنفس الجهة التي أُرسل إليها الإشعار، مع تنبيه على الجوال.`:`The change goes to the same recipients, with a phone alert.`}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`4px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`12px`,fontWeight:`800`,color:`var(--color-text-primary)`},children:[`📝 `,t.notificationTitleLabel]}),(0,m.jsx)(`input`,{type:`text`,value:b.title,onChange:e=>x(t=>({...t,title:e.target.value})),className:`text-field`,style:{height:`38px`,fontSize:`12px`,padding:`0 12px`},required:!0})]}),(0,m.jsxs)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:`4px`},children:[(0,m.jsxs)(`label`,{style:{fontSize:`12px`,fontWeight:`800`,color:`var(--color-text-primary)`},children:[`💬 `,t.notificationContentLabel]}),(0,m.jsx)(`textarea`,{value:b.content,onChange:e=>x(t=>({...t,content:e.target.value})),className:`text-field`,style:{minHeight:`110px`,fontSize:`12px`,padding:`10px 12px`,resize:`vertical`},required:!0})]})]}),(0,m.jsxs)(`footer`,{className:`modal-footer`,style:{padding:`14px 24px`,borderTop:`1px solid var(--color-border)`,display:`flex`,justifyContent:`flex-end`,gap:`10px`},children:[(0,m.jsx)(`button`,{type:`button`,className:`btn-elevated`,onClick:()=>x(null),style:{height:`36px`,padding:`0 16px`,borderRadius:`8px`,fontSize:`12px`,cursor:`pointer`},children:t.cancel}),(0,m.jsxs)(`button`,{type:`submit`,disabled:S,style:{height:`36px`,padding:`0 20px`,borderRadius:`8px`,fontSize:`12px`,fontWeight:`800`,background:`var(--gradient-brand)`,color:`white`,border:`none`,cursor:S?`wait`:`pointer`,display:`flex`,alignItems:`center`,gap:`6px`,opacity:S?.7:1},children:[(0,m.jsx)(ne,{size:14}),(0,m.jsx)(`span`,{children:S?e===`ar`?`جارٍ الحفظ...`:`Saving...`:e===`ar`?`حفظ التعديل وإرساله`:`Save and resend`})]})]})]})]})})]});function Tt(t){let n=t.type===`student`?C.find(e=>e.id===Number(t.studentId)):null,r=Ct(t,n?n.name:t.studentName,n?n.nameEn:t.studentNameEn,t.teacherName,t.teacherNameEn),i=mt(t.date),o=pt(t.date);return(0,m.jsxs)(`div`,{className:`notif-card-modern`,children:[(0,m.jsxs)(`div`,{className:`notif-card-header`,children:[(0,m.jsxs)(`div`,{className:`notif-card-title-area`,children:[(0,m.jsx)(`div`,{className:`notif-card-avatar`,style:{backgroundColor:r.bgGlow,color:r.textColor,border:`1px solid ${r.borderColor}`},children:r.icon}),(0,m.jsxs)(`div`,{children:[(0,m.jsxs)(`h4`,{className:`notif-card-title`,children:[t.title,(0,m.jsxs)(`span`,{style:{fontSize:`10.5px`,fontWeight:`700`,background:t.is_read?`rgba(14, 165, 233, 0.12)`:`rgba(100, 116, 139, 0.12)`,color:t.is_read?`#0284c7`:`#475569`,border:t.is_read?`1px solid rgba(14, 165, 233, 0.3)`:`1px solid rgba(100, 116, 139, 0.25)`,padding:`2px 8px`,borderRadius:`10px`,marginInlineStart:`8px`,display:`inline-flex`,alignItems:`center`,gap:`3px`,verticalAlign:`middle`},title:t.is_read?e===`ar`?`تمت قراءة الإشعار`:`Read`:e===`ar`?`مسجّل في قاعدة بيانات النظام`:`Registered in system database`,children:[(0,m.jsx)(ne,{size:11,strokeWidth:2.5}),(0,m.jsx)(`span`,{children:e===`ar`?t.is_read?`تمت القراءة`:`مسجّل بالنظام`:t.is_read?`Read`:`Registered`})]})]}),(0,m.jsxs)(`div`,{className:`notif-card-meta`,children:[(0,m.jsxs)(`span`,{style:{fontSize:`11px`,fontWeight:`700`,color:r.textColor,background:r.bgGlow,padding:`2px 8px`,borderRadius:`8px`,border:`1px solid ${r.borderColor}`,display:`inline-flex`,alignItems:`center`,gap:`4px`},children:[(0,m.jsx)(ve,{size:11,style:{opacity:.8}}),(0,m.jsx)(`span`,{children:r.label})]}),(0,m.jsxs)(`span`,{style:{fontSize:`11.5px`,color:`var(--color-text-secondary)`,fontWeight:`600`,display:`inline-flex`,alignItems:`center`,gap:`4px`},children:[(0,m.jsx)(a,{size:13,style:{color:`var(--color-primary-ui)`,opacity:.8}}),(0,m.jsxs)(`span`,{children:[i,` (`,o,`)`]}),t.editedAt&&(0,m.jsxs)(`span`,{style:{color:`var(--color-warning, #d97706)`,fontWeight:700},children:[`· `,e===`ar`?`معدَّل`:`Edited`]})]})]})]})]}),(0,m.jsxs)(`div`,{className:`notif-action-btn-group no-print`,onClick:e=>e.stopPropagation(),children:[(0,m.jsx)(`button`,{className:`notif-icon-btn`,onClick:e=>lt(e,t),title:e===`ar`?`نسخ نص الإشعار`:`Copy notification text`,children:ze===t.id?(0,m.jsx)(ne,{size:14,style:{color:`var(--color-success)`}}):(0,m.jsx)(ce,{size:14})}),d(`communications`,`update`)&&(0,m.jsx)(`button`,{className:`notif-icon-btn`,onClick:e=>st(e,t),title:e===`ar`?`تعديل الإشعار`:`Edit notification`,children:(0,m.jsx)(ye,{size:14})}),d(`communications`,`delete`)&&(0,m.jsx)(`button`,{className:`notif-icon-btn danger`,onClick:e=>at(e,t.id),title:e===`ar`?`حذف الإشعار`:`Delete notification`,children:(0,m.jsx)(pe,{size:14})})]})]}),(0,m.jsx)(`p`,{className:`notif-card-body`,children:t.content}),t.attachmentUrl&&(0,m.jsx)(`div`,{style:{marginTop:`8px`,marginBottom:`8px`},children:(0,m.jsx)(`a`,{href:t.attachmentUrl,target:`_blank`,rel:`noreferrer`,title:e===`ar`?`فتح الصورة بالحجم الكامل`:`Open full image`,children:(0,m.jsx)(`img`,{src:t.attachmentUrl,alt:t.title,style:{maxWidth:`240px`,maxHeight:`160px`,objectFit:`cover`,borderRadius:`10px`,border:`1px solid var(--color-border)`}})})}),(0,m.jsxs)(`div`,{className:`notif-card-footer`,children:[(0,m.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:`16px`,flexWrap:`wrap`},children:[(0,m.jsxs)(`span`,{children:[`✍️ `,e===`ar`?`المرسل: `:`Sender: `,(0,m.jsx)(`strong`,{children:ft(t).name})]}),(0,m.jsxs)(`span`,{children:[`🎯 `,e===`ar`?`الموجه إليه: `:`Recipient: `,(0,m.jsx)(`strong`,{style:{color:`var(--color-primary-ui)`},children:xt(t)})]})]}),(()=>{let n=t.receiptStatus||(t.isRead?`read`:`sent`),r=(t.readers||[]).map(e=>e.name).filter(Boolean).join(`، `),i=n===`read`?`#2563eb`:n===`delivered`?`#64748b`:`#94a3b8`,a=n===`sent`?`✓`:`✓✓`,o=n===`read`?e===`ar`?`تمت القراءة${t.readCount>0?` (${t.readCount})`:``}`:`Read${t.readCount>0?` (${t.readCount})`:``}`:n===`delivered`?e===`ar`?`تم الوصول${t.deliveredCount>0?` (${t.deliveredCount})`:``}`:`Delivered${t.deliveredCount>0?` (${t.deliveredCount})`:``}`:e===`ar`?`تم الإرسال`:`Sent`;return(0,m.jsxs)(`div`,{title:r?`قرأه: ${r}`:o,style:{display:`inline-flex`,alignItems:`center`,gap:`6px`,color:i,fontWeight:700,fontSize:`12px`,padding:`3px 8px`,borderRadius:`8px`,background:n===`read`?`rgba(37, 99, 235, 0.08)`:`rgba(100, 116, 139, 0.08)`},children:[(0,m.jsx)(`span`,{style:{fontWeight:900,letterSpacing:`-2px`,fontSize:`13px`},children:a}),(0,m.jsx)(`span`,{children:o})]})})()]})]},t.id)}}function g(){return(0,m.jsx)(h,{})}export{g as default};