/* Views part 6: Ask Claude. A chat assistant inside the app (Claude via the sample capability).
   It checks the app's own lessons, Finance Hub, Econ Lab, talking points and question bank with page tools before
   answering, knows the student's progress, and knows which page the student opened it from. */
'use strict';
Object.assign(NAV_OF,{ask:'ask'}); IC.ask=IC.spark;
const CHAT_KEY='ftdm-ace-chat';
UI.chat=(()=>{ try{ const c=JSON.parse(localStorage.getItem(CHAT_KEY)||'null'); if(c&&Array.isArray(c.msgs)) return {msgs:c.msgs.slice(-40),ctx:c.ctx||null,busy:false}; }catch(e){} return {msgs:[],ctx:null,busy:false}; })();
function chatSave(){ try{ localStorage.setItem(CHAT_KEY,JSON.stringify({msgs:UI.chat.msgs.slice(-40),ctx:UI.chat.ctx})); }catch(e){} }

/* ---------- what page is the student on? ---------- */
function pageContext(){
  const r=route(); const a=r.arg; const cut=(s,n=700)=>String(s||'').slice(0,n);
  if(r.name==='econ'&&a&&ECONPI[a]){ const x=ECONPI[a]; return {label:`${x.code} ${x.title}`,text:`The student is reading the Econ Lab lesson ${x.code} "${x.title}" (PI: ${PI[x.code]?.pi}). Lesson summary: ${cut(x.plain.join(' '))}`}; }
  if(r.name==='hub'&&a&&HUBSUB[a]){ const s=HUBSUB[a]; return {label:s.title,text:`The student is reading the Finance Hub sub-topic "${s.title}" (PIs ${s.pis.join(', ')}). Summary: ${cut(s.what.join(' '))}`}; }
  if(r.name==='pi'&&a&&PI[a]) return {label:`${a} deep dive`,text:`The student is reading the deep dive for PI ${a}: ${PI[a].pi}.`};
  if(r.name==='lesson'&&a&&LESSON[a]) return {label:LESSON[a].title,text:`The student is reading the lesson "${LESSON[a].title}".`};
  if(r.name==='talk'&&a&&TALK[a]){ const t=TALK[a]; return {label:t.title,text:`The student is reading the talking point "${t.title}": ${t.fact} (Source: ${t.source}${t.asof?', as of '+t.asof:''})`}; }
  if(r.name==='case'&&a){ const c=caseById(a); if(c) return {label:caseTitle(c),text:`The student is working on the practice case "${caseTitle(c)}". They play ${c.role}; the judge is the ${c.judge}. Situation: ${cut(c.situation,900)} PIs: ${c.pis.map(p=>p+' '+(PI[p]?.pi||'')).join('; ')}. Judge questions: ${c.questions.join(' | ')}`}; }
  if(r.name==='quiz'&&UI.quiz&&UI.quiz.items[UI.quiz.i]){ const q=QBY[UI.quiz.items[UI.quiz.i]]; const ans=UI.quiz.ans[q.id];
    return {label:'This quiz question',text:`The student is on this practice question (PI ${q.pi}): "${q.q}" Options: ${q.o.join(' | ')}. ${ans?`They answered ${ans.ok?'correctly':'incorrectly, choosing "'+q.o[ans.pick]+'"'}. The correct answer is "${q.o[0]}". Explanation: ${q.e}`:`They have NOT answered yet: give hints and reasoning, but do not reveal which option is correct unless they ask for the answer outright. (For you only: the correct answer is "${q.o[0]}".)`}`}; }
  if(r.name==='drills'&&UI.drill&&DRILL[UI.drill.id]){ const d=DRILL[UI.drill.id]; return {label:'This drill',text:`The student is doing the 60-second drill: ${d.scenario} PIs: ${d.pis.join(', ')}. Model answer for reference: ${d.model}`}; }
  if(r.name==='judge'&&UI.jq){ const pool=judgePool(); const it=pool[UI.jq.i%pool.length]; if(it) return {label:'This judge question',text:`The student is practicing the judge question: "${it.q}". Strong model answer for reference: ${cut(it.model,900)}`}; }
  return null;
}

/* ---------- tools Claude can call to check the app's own content ---------- */
const STOP=new Set('a an the and or of to in on for is are what how why does do with my our your it its be this that about vs versus'.split(' '));
function terms(q){ return String(q||'').toLowerCase().split(/[^a-z0-9:%$.]+/).filter(w=>w.length>1&&!STOP.has(w)); }
let SEARCH_INDEX=null;
function searchIndex(){ if(SEARCH_INDEX) return SEARCH_INDEX; const out=[];
  ECON.pis.forEach(x=>out.push({type:'Econ Lab lesson',id:x.code,title:`${x.code} ${x.title}`,text:[...x.plain,...x.key,...x.ex,'Trap: '+x.trap].join(' ')}));
  HUB.forEach(tp=>tp.subs.forEach(s=>out.push({type:'Finance Hub',id:s.id,title:s.title,text:[...s.what,...s.how,...s.nums,...s.real].join(' ')})));
  D.talk.forEach(t=>out.push({type:'Talking point',id:t.id,title:t.title,text:t.fact+' Say: '+t.say,source:t.source+(t.asof?' (as of '+t.asof+')':'')}));
  D.deep.forEach(d=>out.push({type:'PI deep dive',id:d.pi,title:`${d.pi} ${PI[d.pi]?.pi||''}`,text:Object.entries(d).filter(([k])=>k!=='pi'&&k!=='learn').map(([,v])=>v).flat(3).filter(v=>typeof v==='string').join(' ')}));
  D.cards.forEach(c=>out.push({type:'Lesson flashcard',id:c.id,title:c.t,text:c.d+(c.x?' '+c.x:'')}));
  out.forEach(o=>{ o.hay=(o.title+' '+o.text).toLowerCase(); o.th=o.title.toLowerCase(); });
  return SEARCH_INDEX=out; }
function searchApp(query,n=6){ const ts=terms(query); if(!ts.length) return [];
  return searchIndex().map(o=>{ let s=0; ts.forEach(t=>{ if(o.th.includes(t)) s+=3; if(o.hay.includes(t)) s+=1; }); return [s,o]; }).filter(p=>p[0]>0).sort((a,b)=>b[0]-a[0]).slice(0,n)
    .map(([,o])=>({type:o.type,id:o.id,title:o.title,text:o.text.slice(0,700),source:o.source||'FTDM Ace ('+o.type+')'})); }
function getTopic(id){ id=String(id||'').trim();
  if(ECONPI[id]){ const x=ECONPI[id]; return {type:'Econ Lab lesson',code:x.code,pi:PI[x.code]?.pi,title:x.title,plain:x.plain,key:x.key,financial_services:x.fin,examples:x.ex,trap:x.trap,say_to_judge:x.say,judge_questions:x.qs}; }
  if(HUBSUB[id]){ const s=HUBSUB[id]; return {type:'Finance Hub',title:s.title,pis:s.pis,what:s.what,how:s.how,key_numbers:s.nums,real_world:s.real,traps:s.traps,say:s.say,judge_questions:s.qs}; }
  if(DEEP[id]) return {type:'PI deep dive',pi:id,statement:PI[id]?.pi,...DEEP[id]};
  if(PI[id]) return {type:'Performance indicator',code:id,statement:PI[id].pi,area:PI[id].area,tier:PI[id].tier,past_exams_tested:piHits(id)};
  if(TALK[id]) return TALK[id];
  return {error:'No topic with that id. Use search_app first to find ids.'}; }
function myProgress(){ const wp=weakPIs(8).map(w=>({pi:w.pi,statement:PI[w.pi]?.pi,accuracy:Math.round(w.acc*100)+'%'}));
  return {today:dayKey(),days_until_cluster_exam:daysUntil(S.settings.examDate),cluster_exam_date:S.settings.examDate,days_until_regionals:daysUntil(S.settings.regionalsDate),regionals_date:S.settings.regionalsDate,
    projected_exam_score:projected(),questions_answered:answeredCount(),weak_areas:weakAreas(3),weakest_pis:wp,flashcards_due:dueCards(D.cards).length,
    econ_lab_pis_read:`${econReadCount()}/${ECON_ORDER.length}`,finance_hub_read:`${hubReadCount(HUB_ORDER)}/${HUB_ORDER.length}`}; }
function practiceQuestions(pi,count){ let pool=D.questions; if(pi){ const p=String(pi).trim(); pool=PI[p]?pool.filter(q=>q.pi===p):pool.filter(q=>(q.area+' '+q.q).toLowerCase().includes(p.toLowerCase())); }
  return pick(pool,clamp(+count||3,1,5)).map(q=>({pi:q.pi,question:q.q,correct_answer:q.o[0],wrong_answers:q.o.slice(1),explanation:q.e})); }
const CHAT_TOOLS=[
  {name:'search_app',description:"Search FTDM Ace's own study content (Econ Lab lessons, Finance Hub notes, talking points with dated sources, PI deep dives, lesson flashcards). Use it before stating facts, numbers, laws or current data.",
   inputSchema:{type:'object',properties:{query:{type:'string',description:'A few keywords, e.g. "federal funds rate" or "Roth IRA limit"'}},required:['query']},
   execute:({query})=>{ chatStatus(`Checking the app for “${String(query).slice(0,40)}”…`); return searchApp(query); }},
  {name:'get_topic',description:'Get the full app content for one item by id: an Economics PI code like EC:084, any PI code like FI:574, a Finance Hub sub-topic id, or a talking point id from search_app.',
   inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']},
   execute:({id})=>{ chatStatus(`Reading ${String(id).slice(0,30)}…`); return getTopic(id); }},
  {name:'my_progress',description:"The student's study progress: days until the exam and regionals, projected score, weakest areas and PIs, flashcards due.",
   inputSchema:{type:'object',properties:{}},execute:()=>{ chatStatus('Looking at your progress…'); return myProgress(); }},
  {name:'practice_questions',description:"Get original practice questions from the app's question bank (answer and explanation included) to quiz the student. Ask them one at a time with the options shuffled; never reveal the answer before they reply.",
   inputSchema:{type:'object',properties:{pi:{type:'string',description:'A PI code like EC:083, or a topic word like "inflation". Optional.'},count:{type:'integer',description:'1 to 5'}}},
   execute:({pi,count})=>{ chatStatus('Pulling practice questions…'); return practiceQuestions(pi,count); }},
];

function chatInstructions(){ const ctx=UI.chat.ctx;
  return `You are Claude, the AI study assistant built into FTDM Ace, an app a high school student uses to prepare for DECA's Financial Services Team Decision Making (FTDM) event with a partner. Today is ${dayKey()}. The Finance cluster exam is on ${S.settings.examDate}; regionals are around ${S.settings.regionalsDate}, and the student says the regional roleplay's instructional area is Economics.

How to help:
- Answer like a friendly, sharp coach. Plain language, short paragraphs, under about 180 words unless the student asks for more. Lead with the answer.
- Before stating any fact, number, law, rate or current event, call search_app (or get_topic) and prefer the app's facts. Name the source in brackets, as the app does, e.g. [BLS, Nov. 2026]. If the app doesn't have it, say it's general knowledge and worth double-checking. Never invent statistics. Data newer than your training may be missing, so trust the app's dated facts over memory.
- For roleplay or judge practice, use Answer → Reason → Example → Tie back to the client, and tie ideas to the exact PI wording. When grading an answer, give a score out of 10, one strength, one fix and a stronger version.
- To quiz the student, call practice_questions, ask ONE question at a time with shuffled options (A-D), wait for their reply, then explain why the right answer is right.
- For study planning, call my_progress first.
- Never write out or claim to reproduce real DECA exam questions. For the student's own real-money decisions, explain the ideas and suggest talking with a parent or a licensed professional.
- Formatting: short paragraphs, simple "- " bullets, **bold** for key terms. No tables.${ctx?`\n\nPage context (the student opened chat from this page): ${ctx.text}`:''}`; }

/* ---------- tiny safe markdown ---------- */
function mdLite(s){ const lines=esc(s).split('\n'); let html='', list=null;
  const inline=t=>t.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>');
  const close=()=>{ if(list){ html+=`</${list}>`; list=null; } };
  lines.forEach(l=>{ const b=l.match(/^\s*[-*•]\s+(.*)/), n=l.match(/^\s*\d+[.)]\s+(.*)/), h=l.match(/^#{1,4}\s+(.*)/);
    if(b||n){ const want=b?'ul':'ol'; if(list!==want){ close(); html+=`<${want}>`; list=want; } html+=`<li>${inline((b||n)[1])}</li>`; }
    else { close(); if(h) html+=`<p><strong>${inline(h[1])}</strong></p>`; else if(l.trim()) html+=`<p>${inline(l)}</p>`; } });
  close(); return html; }

/* ---------- view ---------- */
const CHAT_STARTERS=['What should I study today?','Quiz me on my weakest PIs','Explain how interest rates affect a small business, with a real example','Give me an econ judge question and grade my answer','What is the difference between monetary and fiscal policy?','Help me plan a 30-minute prep for an economics case'];
function chatBubble(m,i){ const me=m.role==='user';
  return `<div class="chatmsg ${me?'me':'bot'}">${me?`<div class="bub">${esc(m.content).replace(/\n/g,'<br>')}</div>`:`<div class="bub">${mdLite(m.content)}</div><div class="row chatacts">${CL.tts?`<button class="btn sm ghost" data-a="speakText" data-t="${esc(m.content.slice(0,1900))}">${icon('vol')}Hear it</button>`:''}<button class="btn sm ghost" data-a="copy" data-t="${esc(m.content)}">${icon('copy')}Copy</button></div>`}</div>`; }
V.ask=()=>{
  const C=UI.chat;
  if(!CL.sample) return `<div class="wrap">${head('Ask Claude','Your AI study assistant, built into FTDM Ace.')}<div class="card stack-s"><p>${CL.ready?'Claude isn’t available in this view. Open FTDM Ace on claude.ai while signed in, and allow Claude when the page asks.':'Connecting to Claude…'}</p><p class="small muted">On claude.ai you can ask anything about FTDM: explain a PI, quiz you, grade a judge answer or plan your study day.</p></div></div>`;
  return `<div class="wrap chatwrap">${head('Ask Claude','Ask about any FTDM topic. Claude checks the app’s lessons, Econ Lab, Finance Hub and dated talking points before answering, knows your progress, and can quiz you or grade a judge answer.',C.msgs.length?`<button class="btn sm ghost" data-a="chatClear">New chat</button>`:'')}
  ${C.ctx?`<div class="row nowrap"><span class="chip acc" style="white-space:normal;min-width:0;max-width:100%">About:&nbsp;${esc(C.ctx.label)}</span><button class="chip" data-a="chatNoCtx" aria-label="Stop using page context">×</button></div>`:''}
  <div class="chatlog" id="chatlog" aria-live="polite">${C.msgs.length?C.msgs.map(chatBubble).join(''):`<div class="stack-s"><span class="label">Try asking</span><div class="chips">${CHAT_STARTERS.map(s=>`<button class="chip" data-a="chatStarter" data-t="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`}
    ${C.busy?`<div class="chatmsg bot"><div class="bub" id="chat-live"><span class="muted small" id="chat-status">Thinking…</span></div></div>`:''}</div>
  <div class="chatbar"><textarea class="input" id="chat-in" rows="2" placeholder="Ask anything about FTDM… (Enter to send, Shift+Enter for a new line)" data-in="chatDraft" ${C.busy?'disabled':''}>${esc(UI.chatDraft||'')}</textarea>
    <div class="row nowrap">${CL.dict?`<button class="btn mic" id="mic-chat" data-a="mic" data-target="chat-in" aria-label="Dictate">${icon('mic')}</button>`:''}${C.busy?`<button class="btn" data-a="chatStop">${icon('stop')}Stop</button>`:`<button class="btn primary" data-a="chatSend">Send</button>`}</div></div>
  <p class="tiny faint">Claude can make mistakes. Facts it pulls from the app show their source; check anything time-sensitive before you compete.</p></div>`;
};
function chatStatus(t){ const el=document.getElementById('chat-status'); if(el) el.textContent=t; }
function chatScroll(){ const l=document.getElementById('chatlog'); if(l) l.scrollTop=l.scrollHeight; const last=l&&l.lastElementChild; if(last&&last.scrollIntoView) last.scrollIntoView({block:'end'}); }

async function chatSend(text){
  const C=UI.chat; text=String(text||'').trim(); if(!text||C.busy) return;
  if(!CL.sample){ toast('Claude isn’t available here'); return; }
  C.msgs.push({role:'user',content:text}); UI.chatDraft=''; C.busy=true; chatSave();
  if(route().name!=='ask') location.hash='#ask'; render(); chatScroll();
  const msgs=C.msgs.slice(-16).map(m=>({role:m.role,content:m.content}));
  while(msgs.length&&msgs[0].role!=='user') msgs.shift();
  msgs[0]={role:'user',content:chatInstructions()+'\n\n---\nStudent: '+msgs[0].content};
  C.ctrl=new AbortController(); let out='';
  try{
    const r=await CL.sample(msgs,{cache:false,modelTier:'default',signal:C.ctrl.signal,tools:CHAT_TOOLS,
      onText:({text})=>{ out=text; const el=document.getElementById('chat-live'); if(el){ el.innerHTML=mdLite(text); chatScroll(); } }});
    out=r.text||out; if(r.truncated) out+='\n\n(Answer cut short. Ask me to continue.)';
    C.msgs.push({role:'assistant',content:out||'I couldn’t come up with an answer. Try rephrasing.'});
  }catch(e){
    const msg=e?.name==='AbortError'||e?.code==='aborted'?(out?out+'\n\n(Stopped.)':'(Stopped.)')
      :e?.code==='not_granted'?'Claude isn’t allowed on this page yet. Use the page’s permissions menu to allow Claude, then try again.'
      :e?.code==='rate_limited'?'Too many questions at once. Wait a minute and try again.':(out?out:'Claude couldn’t answer just now. Try again in a moment.');
    C.msgs.push({role:'assistant',content:msg});
  }
  C.busy=false; C.ctrl=null; chatSave(); if(route().name==='ask'){ render(); chatScroll(); const i=$('#chat-in'); if(i) i.focus(); }
}

/* Floating button on every other page: opens chat with that page as context. */
function askFab(){ let b=document.getElementById('askfab');
  if(!b){ b=document.createElement('button'); b.id='askfab'; b.className='askfab'; b.dataset.a='askOpen'; b.setAttribute('aria-label','Ask Claude'); b.innerHTML=`${icon('spark')}<span>Ask Claude</span>`; document.body.appendChild(b); }
  b.hidden=route().name==='ask'||!CL.sample; }

Object.assign(A,{
  askOpen(){ const ctx=pageContext(); if(ctx) UI.chat.ctx=ctx; chatSave(); location.hash='#ask'; setTimeout(()=>{ const i=$('#chat-in'); if(i) i.focus(); },60); },
  chatSend(){ chatSend($('#chat-in')?.value); },
  chatStarter(el){ chatSend(el.dataset.t); },
  chatStop(){ try{ UI.chat.ctrl&&UI.chat.ctrl.abort(); }catch(e){} },
  chatClear(){ if(UI.chat.busy) return; UI.chat={msgs:[],ctx:null,busy:false}; chatSave(); render(); },
  chatNoCtx(){ UI.chat.ctx=null; chatSave(); render(); },
});
Object.assign(IN,{ chatDraft(el){ UI.chatDraft=el.value; } });
document.addEventListener('keydown',e=>{ if(e.target&&e.target.id==='chat-in'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){ e.preventDefault(); chatSend(e.target.value); } });
