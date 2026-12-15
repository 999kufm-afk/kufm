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
    }catch(err){ say('Upload failed: '+(err.message||err)+' Your copy is still here.'); }
    renderTakes();
  };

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
    const key=cur?cur.id+'|'+occDate(cur,n):'';
    const rq=(data.requests||[]).filter(r=>key?r.slot_id+'|'+r.show_date===key:!r.slot_id&&Date.now()-new Date(r.date)<864e5);
    $('odReq').innerHTML=rq.map(r=>`<div class="row"><span style="white-space:normal"><b>${esc(r.type)}</b> from ${esc(r.name)}: ${esc(r.msg)}</span><span style="white-space:nowrap">${r.status==='used'?'<span class="hint">used</span>':`<button class="btn small" data-od="${r.id}">Used on air</button>`}</span></div>`).join('')||'<p class="hint">No requests yet.</p>';
    $('odServer').textContent=server.length?'Server is also recording: '+server.map(r=>r.title).join(', '):'';
  }
  $('odReq').onclick=async e=>{
    const b=e.target.closest('[data-od]'), r=b&&data.requests.find(x=>x.id===b.dataset.od); if(!r) return;
    const old=r.status; r.status='used'; dash();
    try{ if(USE_DB) await KUDB.setRequestStatus(r.id,'used'); else save(); }catch(err){ r.status=old; dash(); alert('Could not update: '+(err.message||err)); }
  };
  const visible=()=>$('adminModal').classList.contains('on')&&!$('tLive').hidden;
  async function poll(){
    if(!visible()) return;
    if(USE_DB){
      try{ SHOW_NOTES=(await KUDB.getShowNotes())||{}; }catch(e){}
      try{ server=await KUDB.listRecordingNow(); }catch(e){ server=[]; }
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
