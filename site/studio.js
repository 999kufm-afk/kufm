/* Staff dashboard: silent manual recording, upload for replay, and the On air view.
   Loaded after the main script, so it shares data, nowNbo, occDate and friends. */
(function(){
  const TK='kur_takes', MAX_PART=45e6;   /* Supabase free plan caps a file at 50 MB */
  const takes=()=>{ try{ return JSON.parse(localStorage.getItem(TK))||[]; }catch(e){ return []; } };
  const saveTakes=a=>{ try{ localStorage.setItem(TK,JSON.stringify(a)); }catch(e){} };
  const curShow=()=>{ const n=nowNbo(); return (data.slots||[]).find(x=>x.start&&x.end&&slotActive(x,n)); };
  const clock=s=>[s/3600,s/60%60,s%60].map(v=>String(Math.floor(v)).padStart(2,'0')).join(':');
  let M=null, starting=false, note='Not recording.';
  const say=t=>{ note=t; paint(); };

  /* ---- record: audio goes only into the recorder, never to the speakers ---- */
  async function start(){
    if(M||starting) return;
    if(!window.MediaRecorder) return say('This browser cannot record. Use Chrome or Edge.');
    starting=true;
    const ctx=new AudioContext(); let el=null, input=null;
    try{
      await ctx.resume();
      let src;
      if($('mnSource').value==='stream'){
        el=new Audio(); el.crossOrigin='anonymous'; el.src=liveUrl();
        src=ctx.createMediaElementSource(el); await el.play();
      }else{
        const dev=$('rcDevice').value;
        input=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,...(dev?{deviceId:{exact:dev}}:{})}});
        src=ctx.createMediaStreamSource(input);
      }
      const out=ctx.createMediaStreamDestination(), an=ctx.createAnalyser();
      src.connect(out); src.connect(an);
      const show=curShow(), title=$('mnTitle').value.trim()||(show?show.title:'KU Radio recording');
      M={ctx,el,input,an,stream:out.stream,title,host:show?show.host||'':'',start:Date.now(),part:1,heard:Date.now()};
      segment();
      try{ if(navigator.wakeLock) M.wake=await navigator.wakeLock.request('screen'); }catch(e){}
      say('Recording "'+title+'". Nothing is played on air.');
    }catch(e){
      if(el) el.pause(); if(input) input.getTracks().forEach(t=>t.stop()); ctx.close(); M=null;
      say('Could not start: '+(e.message||e));
    }
    starting=false; paint();
  }
  function segment(){
    const m=M, type=['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    const mr=new MediaRecorder(m.stream,{mimeType:type,audioBitsPerSecond:64000});
    const chunks=[], began=Date.now(), part=m.part; let size=0;
    mr.ondataavailable=e=>{
      if(!e.data.size) return; chunks.push(e.data); size+=e.data.size;
      if(size>MAX_PART&&M===m&&m.mr===mr){ m.part++; segment(); mr.stop(); }
    };
    mr.onstop=async()=>{
      const sec=Math.round((Date.now()-began)/1000);
      if(!chunks.length||sec<5) return say('Too short, not saved.');
      const id=uid(), key='f_'+id, title=m.title+(m.part>1?' (part '+part+')':'');
      try{ await putFile(key,new Blob(chunks,{type:type.split(';')[0]})); }
      catch(e){ return say('Could not save: '+(e.message||e)); }
      saveTakes([{id,fileKey:key,title,host:m.host,start:new Date(began).toISOString(),duration:sec},...takes()]);
      renderTakes();
      say('Saved "'+title+'" on this computer. Upload it below so listeners can replay it.');
    };
    mr.start(5000); m.mr=mr;
  }
  function stop(){
    const m=M; if(!m) return; M=null;
    m.mr.addEventListener('stop',()=>{ if(m.el) m.el.pause(); if(m.input) m.input.getTracks().forEach(t=>t.stop()); m.ctx.close(); });
    m.mr.stop(); if(m.wake) m.wake.release().catch(()=>{}); say('Saving...');
  }
  window.addEventListener('beforeunload',e=>{ if(M){ e.preventDefault(); e.returnValue=''; } });

  /* ---- takes on this computer ---- */
  function renderTakes(){
    $('mnList').innerHTML=takes().map(t=>`<div class="row"><span>${esc(t.title)} <span class="hint">${esc(fmtD(t.start))} ${esc(fmtT(t.start))}, ${clock(t.duration)}${t.uploaded?' · on the website':''}</span></span><span>${t.uploaded?'':`<button class="btn small primary" data-up="${t.id}">Upload</button> `}<button class="btn small" data-get="${t.id}">Download</button> <button class="btn small danger" data-rm="${t.id}">Remove</button></span></div>`).join('')||'<p class="hint">None yet.</p>';
  }
  $('mnList').onclick=async e=>{
    const b=e.target.closest('button'); if(!b) return;
    const d=b.dataset, t=takes().find(x=>x.id===(d.up||d.get||d.rm)); if(!t) return;
    if(d.rm){
      if(!confirm('Remove this copy from this computer? An uploaded copy stays on the website.')) return;
      await delFile(t.fileKey); saveTakes(takes().filter(x=>x.id!==t.id)); return renderTakes();
    }
    const blob=await getFile(t.fileKey); if(!blob) return say('The file is no longer in this browser.');
    if(d.get){ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=(t.title.replace(/[^\w\- ]+/g,'')||'show')+(blob.type.includes('mp4')?'.m4a':'.webm'); a.click(); return; }
    if(!USE_DB) return say('Uploading needs the online backend.');
    b.disabled=true; b.textContent='Uploading...';
    try{
      await KUDB.publishRecording(blob,t);
      saveTakes(takes().map(x=>x.id===t.id?{...x,uploaded:true}:x));
      say('"'+t.title+'" is now in Recorded shows on the website.');
      loadMine();
    }catch(err){ say('Upload failed: '+(err.message||err)+' Your copy is still here.'); }
    renderTakes();
  };

  /* ---- my uploads on the website (any computer), with delete ---- */
  const mine=document.createElement('div'); $('mnList').after(mine);
  async function loadMine(){
    if(!USE_DB||!KUDB.signedIn()) return;
    mine.innerHTML='<h3 style="margin:14px 0 4px">My uploads on the website</h3>';
    try{
      const rows=await KUDB.myUploads();
      mine.innerHTML+=rows.map(r=>`<div class="row"><span>${esc(r.title)} <span class="hint">${esc(fmtD(r.started_at))} ${esc(fmtT(r.started_at))}, ${clock(r.duration_sec||0)}</span></span><button class="btn small danger" data-wipe="${esc(r.id)}">Delete</button></div>`).join('')||'<p class="hint">None yet.</p>';
    }catch(err){ mine.innerHTML+='<p class="hint">Could not load your uploads: '+esc(err.message||err)+'</p>'; }
  }
  mine.onclick=async e=>{
    const b=e.target.closest('[data-wipe]'); if(!b||!confirm('Delete this recording from the website? This cannot be undone.')) return;
    const id=b.dataset.wipe; b.disabled=true;
    try{
      await KUDB.deleteRecording(id);
      saveTakes(takes().map(x=>'manual-'+x.id===id?{...x,uploaded:false}:x));
      data.shows=data.shows.filter(x=>x.recId!==id); save(); renderShows(); renderTakes(); say('Deleted from the website.');
    }catch(err){ say('Could not delete: '+(err.message||err)); }
    loadMine();
  };
  document.querySelector('[data-tab="tRec"]').addEventListener('click',loadMine);

  /* ---- On air view ---- */
  let server=[];
  function paint(){
    const on=!!M, time=on?clock((Date.now()-M.start)/1000):'';
    const quiet=on&&Date.now()-M.heard>10000?' No sound detected: check the source.':'';
    ['mnStatus','odRec'].forEach(i=>$(i).textContent=(on?time+'  ':'')+note+quiet);
    ['mnToggle','odToggle'].forEach(i=>{ $(i).textContent=on?'Stop and save':'Start recording'; });
    $('mnSource').disabled=on;
  }
  function dash(){
    const n=nowNbo(), cur=curShow(), nx=nextSlot(n);
    const left=cur?(toMin(cur.end)-n.mins+1440)%1440:0;
    $('odNow').innerHTML=(cur?`<b>ON AIR NOW</b> ${esc(cur.title)}${cur.host?' with '+esc(cur.host):''} (${cur.start}-${cur.end}), ${left} min left`:'<b>OFF AIR</b> No scheduled show right now.')+(nx?`<br><span class="hint">Up next: ${esc(nx.slot.title)} at ${nx.slot.start}</span>`:'');
    $('odNotes').innerHTML=noteHtml(liveNote(cur,n))||'<p class="hint">No show notes published.</p>';
    extras(n,cur,nx);
    $('odServer').textContent=server.length?'Server is also recording: '+server.map(r=>r.title).join(', '):'';
  }
  /* ---- host extras: clock, queue, run sheet, schedule, social post, recent recordings ---- */
  const LS=(k,d)=>{ try{ const v=localStorage.getItem(k); return v===null?d:JSON.parse(v); }catch(e){ return d; } };
  const LSset=(k,v)=>{ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(e){} };
  const sig={}; const put=(id,html)=>{ if(sig[id]===html) return; sig[id]=html; $(id).innerHTML=html; };
  const hhmm=m=>String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  const fmtLeft=s=>{ const m=Math.floor(s/60), r=s%60; return m+':'+String(r).padStart(2,'0'); };

  function clockBox(n,cur,nx){
    const sec=new Date().getSeconds(), nowS=n.mins*60+sec;
    $('hcTime').textContent=hhmm(n.mins)+':'+String(sec).padStart(2,'0');
    const box=$('hcBox'); let msg='', pct=0, warn=false;
    if(cur){
      const st=toMin(cur.start), en=toMin(cur.end);
      const total=(((en-st)+1440)%1440||1440)*60;
      const left=(((en*60-nowS)%86400)+86400)%86400;
      pct=Math.max(0,Math.min(100,(total-left)/total*100));
      warn=left<=300;
      msg='<b>'+esc(cur.title)+'</b>: '+fmtLeft(left)+' left'+(warn?(left<=60?' - under a minute, wrap up now.':' - 5 minutes to go, prepare to wrap up'+(nx?' and hand over to '+esc(nx.slot.title):'')+'.'):'');
    }else if(nx){
      const mins=Math.ceil(nx.delta);
      msg='Off air. Next: <b>'+esc(nx.slot.title)+'</b> at '+nx.slot.start+(mins<=1440?' (in '+(mins>=60?Math.floor(mins/60)+' h ':'')+mins%60+' min)':'');
    }else msg='No shows in the schedule.';
    box.classList.toggle('warn',warn);
    if($('hcMsg').innerHTML!==msg) $('hcMsg').innerHTML=msg;
    $('hcBar').style.width=pct+'%';
  }

  function queue(n,cur){
    if(cur&&!ownsShow(cur)){ $('qCount').textContent=''; put('odReq','<p class="hint">This is '+esc(cur.host||'another host')+'\'s show. Requests for it are shown to them.</p>'); return; }
    const key=cur?cur.id+'|'+occDate(cur,n):'';
    const all=(data.requests||[]).filter(r=>key?(r.slot_id+'|'+r.show_date===key):(!r.slot_id&&Date.now()-new Date(r.date)<864e5));
    const st=r=>r.status||'new';
    const open=all.filter(r=>st(r)==='new').sort((a,b)=>new Date(a.date)-new Date(b.date));
    const seen=all.filter(r=>st(r)==='seen').sort((a,b)=>new Date(a.date)-new Date(b.date));
    const used=all.filter(r=>st(r)==='used').length;
    $('qCount').textContent=all.length?('('+open.length+' waiting, '+used+' played)'):'';
    const row=(r,k)=>`<div class="hc-q ${k==='seen'?'seen':''}"><div class="b"><span class="tag">${esc(r.type)}</span><b>${esc(r.name)}</b> <span class="hint">${esc(fmtT(r.date))}</span><br>${esc(r.msg)}</div><div style="white-space:nowrap"><button class="btn small primary" data-qs="${esc(r.id)}" data-to="used">Played</button> ${k==='seen'?'':`<button class="btn small" data-qs="${esc(r.id)}" data-to="seen">Skip</button>`}</div></div>`;
    put('odReq',(open.map(r=>row(r,'new')).join('')+seen.map(r=>row(r,'seen')).join(''))||'<p class="hint">Queue is empty.</p>');
  }
  $('odReq').onclick=async e=>{
    const b=e.target.closest('[data-qs]'), r=b&&(data.requests||[]).find(x=>x.id===b.dataset.qs); if(!r) return;
    const old=r.status, to=b.dataset.to; r.status=to; dash();
    try{ if(USE_DB) await KUDB.setRequestStatus(r.id,to); else save(); }catch(err){ r.status=old; dash(); alert('Could not update: '+(err.message||err)); }
  };

  /* run sheet: any live show today or tomorrow, so hosts can prepare before it starts */
  const RS_DEF=['Intro and greetings','Weather and time check','News / headlines','Ad break','Shoutouts and requests','Outro and handover'];
  const rsTpl=()=>{ const t=LS('kur_rs_tpl',null); return Array.isArray(t)&&t.length?t:RS_DEF; };
  let RS_SHOW={};
  const rsLocked=t=>!!(t&&Array.isArray(RS_SHOW[t.slot.id])&&RS_SHOW[t.slot.id].length);
  const rsItems=t=>rsLocked(t)?RS_SHOW[t.slot.id]:rsTpl();
  const rsKey=t=>t?'kur_rs_'+t.slot.id+'|'+t.date:'';
  let rsPick='';
  function rsOptions(n){
    const out=[], live=x=>x.type!=='rec'&&x.start&&x.end;
    const byStart=(a,b)=>toMin(a.start)-toMin(b.start);
    (data.slots||[]).filter(x=>live(x)&&ownsShow(x)&&((x.days||[]).includes(n.day)||slotActive(x,n))).sort(byStart).forEach(x=>out.push({slot:x,date:occDate(x,n),day:'today'}));
    const tm=(n.day+1)%7;
    (data.slots||[]).filter(x=>live(x)&&ownsShow(x)&&(x.days||[]).includes(tm)).sort(byStart).forEach(x=>{ const d=nboDate(1); if(!out.some(o=>o.slot.id===x.id&&o.date===d)) out.push({slot:x,date:d,day:'tomorrow'}); });
    return out;
  }
  function rsTarget(n,cur){
    const opts=rsOptions(n);
    if(rsPick){ const o=opts.find(x=>x.slot.id+'|'+x.date===rsPick); if(o) return {...o,live:!!(cur&&cur.id===o.slot.id&&o.date===occDate(cur,n))}; }
    if(cur&&ownsShow(cur)) return {slot:cur,date:occDate(cur,n),day:'today',live:true};
    const today=nboDate(0), up=opts.find(x=>x.date>today||toMin(x.slot.start)>n.mins);
    return up?{...up,live:false}:null;
  }
  function runSheet(n,cur){
    const t=rsTarget(n,cur), opts=rsOptions(n);
    put('rsShow',opts.map(o=>{ const v=o.slot.id+'|'+o.date, on=cur&&cur.id===o.slot.id&&o.date===occDate(cur,n); return `<option value="${esc(v)}">${esc(o.slot.title)} ${o.slot.start}-${o.slot.end} (${o.day})${on?' - ON AIR':''}</option>`; }).join('')||'<option value="">No live shows today or tomorrow</option>');
    if(t&&$('rsShow').value!==t.slot.id+'|'+t.date) $('rsShow').value=t.slot.id+'|'+t.date;
    if(!t){ put('rsList','<p class="hint">'+(MY_ROLE==='host'&&!MY_NAME?'Your name is not set yet. Ask the admin to add it under Staff access, the same as in the schedule.':MY_ROLE==='host'?'None of your shows are scheduled today or tomorrow.':'No live show to prepare. Add shows in the schedule first.')+'</p>'); return; }
    hdRestore(t);
    const k=rsKey(t), done=LS(k,{}), items=rsItems(t), lock=rsLocked(t);
    $('rsNew').disabled=lock; $('rsAdd').disabled=lock;
    put('rsList',(t.live?'':`<p class="hint">Preparing for <b>${esc(t.slot.title)}</b> (${esc(fmtD(t.date))}, ${t.slot.start}). Your segments and ticks are saved and ready when the show starts.</p>`)+(lock?'<p class="hint">This run sheet was set by the admin. You can tick items off.</p>':'')+items.map((x,i)=>`<div class="hc-chk ${done[i]?'done':''}"><input type="checkbox" data-rs="${i}" ${done[i]?'checked':''}><span>${esc(x)}</span>${lock?'':`<button class="btn small" data-rsdel="${i}" title="Remove">&times;</button>`}</div>`).join(''));
  }
  $('rsShow').onchange=()=>{ rsPick=$('rsShow').value; dash(); };
  $('rsList').onclick=e=>{
    const n=nowNbo(), cur=curShow(), t=rsTarget(n,cur), k=rsKey(t); if(!k) return;
    const c=e.target.closest('[data-rs]'), d=e.target.closest('[data-rsdel]');
    if(c){ const done=LS(k,{}); done[c.dataset.rs]=c.checked; LSset(k,done); runSheet(n,cur); hdQueue(); }
    if(d&&!rsLocked(t)){ const tp=rsTpl().slice(); tp.splice(+d.dataset.rsdel,1); LSset('kur_rs_tpl',tp); LSset(k,{}); runSheet(n,cur); hdQueue(); }
  };
  $('rsAdd').onclick=()=>{ const v=$('rsNew').value.trim(); if(!v||rsLocked(rsTarget(nowNbo(),curShow()))) return; LSset('kur_rs_tpl',[...rsTpl(),v.slice(0,60)]); $('rsNew').value=''; runSheet(nowNbo(),curShow()); hdQueue(); };
  $('rsNew').onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); $('rsAdd').click(); } };
  $('rsReset').onclick=()=>{ const n=nowNbo(), cur=curShow(), k=rsKey(rsTarget(n,cur)); if(k){ LSset(k,{}); runSheet(n,cur); hdQueue(); } };
  (function cleanRs(){ try{ const old=nboDate(-7); Object.keys(localStorage).forEach(k=>{ if(k.startsWith('kur_rs_')&&k!=='kur_rs_tpl'){ const d=k.split('|')[1]||''; if(d&&d<old) localStorage.removeItem(k); } }); }catch(e){} })();

  /* today's schedule */
  $('hsMine').checked=!!LS('kur_mine',false); $('hsName').value=LS('kur_hostname','');
  $('hsMine').onchange=()=>{ LSset('kur_mine',$('hsMine').checked); dash(); };
  $('hsName').oninput=()=>{ LSset('kur_hostname',$('hsName').value.trim()); dash(); };
  function schedule(n,cur){
    const mine=$('hsMine').checked, nm=$('hsName').value.trim().toLowerCase();
    let list=(data.slots||[]).filter(x=>x.start&&x.end&&((x.days||[]).includes(n.day)||slotActive(x,n))).sort((a,b)=>toMin(a.start)-toMin(b.start));
    if(MY_ROLE==='host') list=list.filter(ownsShow);
    if(mine&&nm) list=list.filter(x=>String(x.host||'').toLowerCase().includes(nm));
    put('hsList',list.map(x=>{ const on=cur&&cur.id===x.id, past=!on&&toMin(x.end)<=n.mins&&toMin(x.end)>toMin(x.start);
      return `<div class="hc-slot ${on?'on':''} ${past?'past':''}"><span class="tm">${x.start} - ${x.end}</span><span style="flex:1;min-width:0"><b>${esc(x.title)}</b>${x.host?' <span class="hint">with '+esc(x.host)+'</span>':''}</span>${on?'<b style="color:#d62b2b;font-size:12px">ON AIR</b>':x.type==='rec'?'<span class="hint">recorded</span>':''}</div>`; }).join('')||'<p class="hint">'+(mine&&nm?'None of today\'s shows match that name.':'Nothing scheduled today.')+'</p>');
  }

  /* quick social post */
  let spSrc='', spDirty=false;
  const siteUrl=()=>{ try{ return new URL('../',location.href).href; }catch(e){ return ''; } };
  function social(n,cur,nx){
    const note=cur?liveNote(cur,n):null;
    let t;
    if(cur){
      t='ON AIR NOW on KU Radio 99.9 FM: '+cur.title+(cur.host?' with '+cur.host:'')+'.'+(note&&note.topic?'\nToday: '+note.topic:'')+(note&&note.guests?'\nIn the studio: '+note.guests:'')+'\nListen live: '+siteUrl();
    }else if(nx){
      t='Coming up on KU Radio 99.9 FM at '+nx.slot.start+': '+nx.slot.title+(nx.slot.host?' with '+nx.slot.host:'')+'.\nSee the show: '+siteUrl().replace(/\/+$/,'')+'/show/'+nx.slot.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'/';
    }else t='KU Radio 99.9 FM. Listen live: '+siteUrl();
    if(t!==spSrc){ spSrc=t; if(!spDirty||document.activeElement!==$('spText')){ $('spText').value=t; spDirty=false; } social_links(); }
  }
  function social_links(){ const v=encodeURIComponent($('spText').value); $('spWa').href='https://wa.me/?text='+v; $('spX').href='https://twitter.com/intent/tweet?text='+v; }
  $('spText').oninput=()=>{ spDirty=true; social_links(); hdQueue(true); };
  $('spWa').addEventListener('click',()=>hdQueue(true)); $('spX').addEventListener('click',()=>hdQueue(true));
  $('spCopy').onclick=async()=>{
    const t=$('spText').value; let ok=false;
    try{ await navigator.clipboard.writeText(t); ok=true; }catch(e){ try{ $('spText').select(); ok=document.execCommand('copy'); }catch(e2){} }
    hdQueue(true); $('spMsg').textContent=ok?'Copied.':'Could not copy, select the text and copy it.'; setTimeout(()=>$('spMsg').textContent='',2500);
  };

  /* recent recordings: this computer (not yet uploaded) + website */
  let hrUrl='';
  function recent(){
    const local=takes().filter(t=>!t.uploaded).map(t=>({src:'local',id:t.id,title:t.title,date:t.start,dur:t.duration}));
    const web=(data.shows||[]).filter(s=>s.rec&&safeUrl(s.url)).map(s=>({src:'web',id:s.id,title:s.title,date:s.date,dur:s.duration,url:s.url}));
    const all=[...local,...web].sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,6);
    put('hrList',all.map(r=>`<div class="hc-slot"><span style="flex:1;min-width:0"><b>${esc(r.title)}</b><br><span class="hint">${esc(fmtD(r.date))} ${esc(fmtT(r.date))}${r.dur?', '+clock(r.dur):''} &middot; ${r.src==='local'?'on this computer':'on the website'}</span></span><button class="btn small primary" data-hrp="${esc(r.id)}" data-src="${r.src}">Play</button> ${r.src==='local'?`<button class="btn small" data-hrg="${esc(r.id)}">Download</button>`:`<a class="btn small" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener" download>Download</a>`}</div>`).join('')||'<p class="hint">No recordings yet.</p>');
  }
  $('hrList').onclick=async e=>{
    const p=e.target.closest('[data-hrp]'), g=e.target.closest('[data-hrg]'); if(!p&&!g) return;
    const id=(p||g).dataset.hrp||(g&&g.dataset.hrg), a=$('hrAudio');
    if(p&&p.dataset.src==='web'){ const s=(data.shows||[]).find(x=>x.id===id); if(!s) return; a.src=safeUrl(s.url); a.hidden=false; a.play().catch(()=>{}); return; }
    const t=takes().find(x=>x.id===id); if(!t) return;
    const blob=await getFile(t.fileKey); if(!blob){ say('The file is no longer in this browser.'); return; }
    if(g){ const l=document.createElement('a'); l.href=URL.createObjectURL(blob); l.download=(t.title.replace(/[^\w\- ]+/g,'')||'show')+(blob.type.includes('mp4')?'.m4a':'.webm'); l.click(); return; }
    if(hrUrl) URL.revokeObjectURL(hrUrl); hrUrl=URL.createObjectURL(blob); a.src=hrUrl; a.hidden=false; a.play().catch(()=>{});
  };


  /* ---- save host activity to Supabase (admin sees it in Host activity) ---- */
  const myEmail=()=>{ try{ return String(KUDB.email()||'').toLowerCase(); }catch(e){ return ''; } };
  let hdT=null, hdCtx=null, hdPost='', hdPostFor='';
  const hdLoaded={};
  function hdQueue(withPost){
    if(!USE_DB||!KUDB.signedIn()||!myEmail()) return;
    const n=nowNbo(), t=rsTarget(n,curShow()); if(!t) return;
    const date=t.date, key=t.slot.id+'|'+date;
    if(hdPostFor!==key){ hdPostFor=key; hdPost=''; }
    if(withPost) hdPost=$('spText').value;
    hdCtx={slot:t.slot,date};
    clearTimeout(hdT); hdT=setTimeout(hdFlush,3000);
  }
  async function hdFlush(){
    const c=hdCtx; if(!c) return; hdCtx=null;
    const em=myEmail(), k='kur_rs_'+c.slot.id+'|'+c.date;
    const row={id:c.slot.id+'|'+c.date+'|'+em, slot_id:c.slot.id, show_date:c.date, show_title:String(c.slot.title||'').slice(0,200),
      editor_email:em, editor_name:$('hsName').value.trim().slice(0,40), checks:LS(k,{}), items:rsItems({slot:c.slot}), post:hdPost.slice(0,600), updated_at:new Date().toISOString()};
    try{ await KUDB.saveHostActivity(row); }catch(e){ hdCtx=c; clearTimeout(hdT); hdT=setTimeout(hdFlush,20000); }
  }
  async function hdRestore(t){
    const k=rsKey(t), em=myEmail(), cur=t.slot, n=null;
    if(!USE_DB||!em||!KUDB.signedIn()||Date.now()-hdLoaded[k]<30000) return;
    hdLoaded[k]=Date.now();
    try{
      const date=t.date, rows=await KUDB.getHostActivity(cur.id+'|'+date+'|'+em), r=rows&&rows[0];
      hdLoaded[k]=Infinity; if(!r) return;
      if(Array.isArray(r.items)&&r.items.length&&localStorage.getItem('kur_rs_tpl')===null) LSset('kur_rs_tpl',r.items);
      if(r.checks&&localStorage.getItem(k)===null) LSset(k,r.checks);
      if(r.post&&!spDirty){ hdPost=r.post; hdPostFor=cur.id+'|'+date; $('spText').value=r.post; spDirty=true; social_links(); }
      runSheet(nowNbo(),curShow());
    }catch(e){}
  }
  window.addEventListener('beforeunload',()=>{ if(hdCtx) hdFlush(); });

  /* ---- admin: Host activity tab ---- */
  async function hostTab(){
    if(!USE_DB){ $('haList').innerHTML='<p class="hint">Needs the online backend.</p>'; return; }
    $('haMsg').textContent='Loading...';
    try{
      const rows=await KUDB.listHostActivity();
      $('haMsg').textContent=rows.length+' record'+(rows.length===1?'':'s')+', updated '+new Date().toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'});
      $('haList').innerHTML=rows.map(r=>{
        const items=Array.isArray(r.items)?r.items:[], ck=r.checks||{}, done=items.filter((_,i)=>ck[i]).length;
        return `<div class="hc-slot" style="display:block;margin-bottom:10px">
          <div><b>${esc(r.show_title)}</b> <span class="hint">${esc(fmtD(r.show_date))}</span></div>
          <div class="hint">${esc(r.editor_name||r.editor_email)} (${esc(r.editor_email)}) &middot; last change ${esc(fmtT(r.updated_at))} on ${esc(fmtD(String(r.updated_at).slice(0,10)))}</div>
          <div style="margin:6px 0"><b>Run sheet: ${done}/${items.length}</b><br>${items.map((t,i)=>(ck[i]?'&#10003; ':'&#9675; ')+esc(t)).join('<br>')||'<span class="hint">No segments.</span>'}</div>
          ${r.post?`<div style="white-space:pre-wrap;background:var(--panel);border-radius:10px;padding:8px 10px;font-size:13px"><span class="hint">Last social post:</span><br>${esc(r.post)}</div>`:'<div class="hint">No social post used.</div>'}
        </div>`; }).join('')||'<p class="hint">Nothing yet. Records appear after a host ticks the run sheet or uses the social post.</p>';
    }catch(err){ $('haMsg').textContent=''; $('haList').innerHTML='<p class="hint">Could not load: '+esc(err.message||err)+' (run supabase/step4-host-activity.sql first).</p>'; }
  }
  $('haRefresh').onclick=hostTab;
  document.querySelector('[data-tab="tHost"]').addEventListener('click',hostTab);

  /* ---- admin: set the run sheet for one show ---- */
  let rsaItems=[];
  const rsaSlot=()=>$('rsaShow').value;
  function rsaFillSelect(){
    const list=(data.slots||[]).filter(x=>x.type!=='rec'&&x.start&&x.end).sort((a,b)=>toMin(a.start)-toMin(b.start));
    const prev=$('rsaShow').value;
    $('rsaShow').innerHTML=list.map(x=>`<option value="${esc(x.id)}">${esc(x.title)} ${x.start}-${x.end} (${esc(daysLabel(x.days||[]))})${x.host?' - '+esc(x.host):''}${Array.isArray(RS_SHOW[x.id])&&RS_SHOW[x.id].length?' *':''}</option>`).join('')||'<option value="">No live shows in the schedule</option>';
    if(prev&&list.some(x=>x.id===prev)) $('rsaShow').value=prev;
  }
  function rsaLoad(){
    const id=rsaSlot(), set=RS_SHOW[id];
    rsaItems=Array.isArray(set)&&set.length?set.slice():[...RS_DEF];
    $('rsaMsg').textContent=Array.isArray(set)&&set.length?'Saved run sheet loaded.':'Not saved yet: starting from the standard list.';
    rsaDraw();
  }
  function rsaDraw(){
    $('rsaList').innerHTML=rsaItems.map((t,i)=>`<div class="hc-row"><input type="text" maxlength="60" data-rsai="${i}" value="${esc(t)}"><button class="btn small" data-rsau="${i}" title="Move up">&uarr;</button><button class="btn small" data-rsad="${i}" title="Remove">&times;</button></div>`).join('')||'<p class="hint">No segments yet.</p>';
  }
  $('rsaList').oninput=e=>{ const i=e.target.dataset&&e.target.dataset.rsai; if(i!==undefined) rsaItems[+i]=e.target.value; };
  $('rsaList').onclick=e=>{
    const u=e.target.closest('[data-rsau]'), d=e.target.closest('[data-rsad]');
    if(u){ const i=+u.dataset.rsau; if(i>0){ [rsaItems[i-1],rsaItems[i]]=[rsaItems[i],rsaItems[i-1]]; rsaDraw(); } }
    if(d){ rsaItems.splice(+d.dataset.rsad,1); rsaDraw(); }
  };
  $('rsaAdd').onclick=()=>{ const v=$('rsaNew').value.trim(); if(!v) return; rsaItems.push(v.slice(0,60)); $('rsaNew').value=''; rsaDraw(); };
  $('rsaNew').onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); $('rsaAdd').click(); } };
  $('rsaShow').onchange=rsaLoad;
  $('rsaSave').onclick=async()=>{
    const id=rsaSlot(), slot=(data.slots||[]).find(x=>x.id===id); if(!slot) return;
    const items=rsaItems.map(x=>String(x).trim()).filter(Boolean);
    if(!items.length){ $('rsaMsg').textContent='Add at least one segment, or use Clear.'; return; }
    $('rsaMsg').textContent='Saving...';
    try{ await KUDB.saveRunsheet(id,slot.title,items,myEmail()); RS_SHOW[id]=items; rsaItems=items.slice(); rsaFillSelect(); rsaDraw(); $('rsaMsg').textContent='Saved. The host sees it within 20 seconds.'; }
    catch(err){ $('rsaMsg').textContent='Could not save: '+(err.message||err)+' (run supabase/step6-show-runsheets.sql first).'; }
  };
  $('rsaClear').onclick=async()=>{
    const id=rsaSlot(); if(!id||!confirm('Remove this run sheet? The host goes back to their own list.')) return;
    try{ await KUDB.deleteRunsheet(id); delete RS_SHOW[id]; rsaFillSelect(); rsaLoad(); $('rsaMsg').textContent='Cleared.'; }
    catch(err){ $('rsaMsg').textContent='Could not clear: '+(err.message||err); }
  };
  document.querySelector('[data-tab="tRunsheet"]').addEventListener('click',async()=>{
    if(!USE_DB){ $('rsaMsg').textContent='Needs the online backend.'; return; }
    try{ RS_SHOW=Object.fromEntries((await KUDB.listRunsheets()).map(r=>[r.slot_id,r.items])); }catch(e){}
    rsaFillSelect(); rsaLoad();
  });

  function extras(n,cur,nx){ clockBox(n,cur,nx); queue(n,cur); runSheet(n,cur); schedule(n,cur); social(n,cur,nx); recent(); }

  const visible=()=>$('adminModal').classList.contains('on')&&!$('tLive').hidden;
  async function poll(){
    if(!visible()) return;
    if(USE_DB){
      try{ SHOW_NOTES=(await KUDB.getShowNotes())||{}; }catch(e){}
      try{ server=await KUDB.listRecordingNow(); }catch(e){ server=[]; }
      try{ RS_SHOW=Object.fromEntries((await KUDB.listRunsheets()).map(r=>[r.slot_id,r.items])); }catch(e){}
      await refreshRequests();
    }
    dash();
  }
  $('mnToggle').onclick=$('odToggle').onclick=()=>M?stop():start();
  $('odEdit').onclick=()=>document.querySelector('[data-tab="tNotes"]').click();
  document.querySelector('[data-tab="tLive"]').addEventListener('click',()=>{ dash(); poll(); });
  document.querySelector('[data-tab="tRec"]').addEventListener('click',renderTakes);
  setInterval(()=>{
    if(M){ const a=new Uint8Array(M.an.fftSize); M.an.getByteTimeDomainData(a); if(a.some(v=>Math.abs(v-128)>2)) M.heard=Date.now(); paint(); }
    if(visible()) dash();
  },1000);
  setInterval(poll,20000); setTimeout(poll,3000);
  renderTakes(); paint(); dash();
})();
