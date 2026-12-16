/* home page: coming shows on a small screen in the player, VU meter under the volume, live post or poll of the on-air show */
(function(){
  const el=(t,c,p)=>{ const e=document.createElement(t); if(c) e.className=c; if(p) p.appendChild(e); return e; };
  const st=el('style','',document.head);
  st.textContent='.nx{display:block;margin-top:4px;font-weight:800;font-size:15px;color:#f2b705}'
    +'@media(max-width:800px){.h-art{display:grid}.h-art .h-photo{width:100%;max-width:330px;margin:0 auto}.hero2 .h-main{padding-bottom:0;gap:0}}'
    +'.d-on{white-space:nowrap}.dock .d-live{gap:12px;margin-left:-8px}.d-live .d-txt{flex:0 1 165px;width:165px;min-width:0;padding-left:4px}.d-live .np{font-size:14px}.dock .np span{animation:none;padding:0;display:block;overflow:hidden;text-overflow:ellipsis}.dock #status{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    /* small old-style screen with the coming shows */
    +'.crt{flex:none;width:clamp(108px,34vw,132px);height:108px;margin-left:auto;margin-right:-12px;box-sizing:border-box;padding:0 9px;position:relative;overflow:hidden;border:2px solid rgba(255,255,255,.22);border-radius:12px;background:#0d1220;box-shadow:inset 0 0 14px rgba(0,0,0,.85),0 0 0 3px rgba(255,255,255,.05);font:9.5px/13px ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace;color:#5dff8a;text-shadow:0 0 3px #2bd45f}'
    +'.crt[hidden]{display:none}.crt .roll{opacity:.6;padding-top:14px;animation:roll 30s linear infinite}.crt:hover .roll{animation-play-state:paused}'
    +'.crt p{margin:0 0 11px;font:inherit;color:inherit}.crt p span{display:block;overflow-wrap:anywhere}'
    +'.crt::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(transparent 0 2px,rgba(13,18,32,.5) 2px 3px),linear-gradient(#0d1220,transparent 10%,transparent 84%,#0d1220)}'
    +'@keyframes roll{to{transform:translateY(-50%)}}@media(prefers-reduced-motion:reduce){.crt .roll{animation:none}}'
    +'.d-vol{flex-direction:column;align-items:stretch;justify-content:center;gap:10px}.dock .d-vol .vol{flex:none}.dock .d-vol .meter{width:100%}'
    /* wide screens: player group to the left edge, volume to the right edge */
    +'@media(min-width:1180px){.dock .dock-main{max-width:none;padding-left:36px;padding-right:36px;column-gap:40px;grid-template-columns:minmax(380px,1.2fr) minmax(300px,1fr) minmax(260px,.9fr)}.dock .d-live{margin-left:0}.d-live .crt{margin-left:24px;margin-right:auto}.d-tune{width:100%;max-width:440px;justify-self:center}}'
    /* phones: the home page fills one screen and ends with the player */
    +'@media(max-width:620px){.hero2{min-height:calc(100vh - 70px);min-height:calc(100svh - 70px)}.hero2 .h-main{display:flex;flex-direction:column;flex:1 0 auto;padding-top:12px;padding-bottom:0}'
    +'h1.big{margin-bottom:8px}.h-copy .lead{font-size:14px;line-height:1.45;margin:0 0 10px}.h-btns .btn{padding-top:9px;padding-bottom:9px}'
    +'.hero2 .h-art{display:block;flex:1 0 60px;position:relative;width:100%}.hero2 .h-art .h-photo{position:absolute;inset:0;width:100%;height:100%;max-width:none;margin:0;object-fit:cover;object-position:center 30%}.hero2 .h-art{margin-left:-20px;margin-right:-20px;width:calc(100% + 40px)}'
    +'.dock .dock-main{row-gap:10px;padding-top:10px;padding-bottom:10px}.dock .crt{width:clamp(140px,45vw,190px);height:128px;margin-right:-14px;padding:0 8px;font-size:10.5px;line-height:14px}.dock .d-live{gap:8px}.dock .d-live .d-txt{flex:1 1 0;width:auto;padding-left:0}.dock #playBtn{width:48px;height:48px}.dock .d-freq b{font-size:34px}.dock .dial{margin-top:2px;height:30px}.d-vol{gap:6px}.dock .d-vol .meter{height:48px}.dock .np{white-space:normal;-webkit-mask-image:none;mask-image:none}.dock .np span{white-space:normal;overflow:visible}'
    +'.dstats .wrap{grid-template-columns:repeat(4,1fr);gap:4px;padding:6px 8px}.dstats b,.dstats .hot b{font-size:13px}.dstats span{display:block;font-size:9px;line-height:1.2}body.athome .toTop{display:none}}'
    +'.lpost[hidden]{display:none}.lpost{margin-top:16px;max-width:520px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:#fff;display:grid;gap:8px}.lpost button{text-align:left}';
  /* VU meter sits under the volume bar */
  const vol=document.querySelector('.d-vol'), meter=document.getElementById('meter');
  if(vol&&meter){ vol.append(meter); window.dispatchEvent(new Event('resize')); }
  /* keep the back-to-top button off the home screen */
  const athome=()=>document.body.classList.toggle('athome',scrollY<200); addEventListener('scroll',athome,{passive:true}); athome();

  const crt=el('a','crt',document.querySelector('.d-live')); crt.target='_blank'; crt.hidden=true;
  const roll=el('div','roll',crt);
  let notes={}, listed='';
  const loadNotes=()=>Promise.resolve().then(()=>KUDB.getShowNotes()).then(n=>{ notes=n||{}; comingUp(); }).catch(()=>{});
  /* the shows still to come, soonest first (Nairobi time), with that day's guests from the dashboard */
  function comingUp(){
    const n=nowNbo(), list=[], mins=t=>+t.slice(0,2)*60 + +t.slice(3);
    for(let d=0;d<8&&list.length<5;d++){
      const date=new Date(Date.now()+3*36e5+d*864e5).toISOString().slice(0,10);
      data.slots.filter(s=>s.days.includes((n.day+d)%7)&&(d>0||mins(s.start)>n.mins))
        .sort((a,b)=>mins(a.start)-mins(b.start))
        .forEach(s=>{ if(list.length<5) list.push({s,d,day:DAYS[(n.day+d)%7],topic:(notes[s.id+'|'+date]||{}).topic,guests:(notes[s.id+'|'+date]||{}).guests}); });
    }
    crt.hidden=!list.length; if(!list.length) return;
    const line=t=>'<span>'+esc(t)+'</span>';
    const html=list.map((x,i)=>'<p>'+line((i?'':'NEXT ')+(x.d===0?'':x.d===1?'TMRW ':x.day+' ')+x.s.start)
      +line(x.s.title.toUpperCase())+(x.s.host?line(x.s.host):'')+(x.topic?line('topic: '+x.topic):'')+(x.guests?line('guest: '+x.guests):'')+'</p>').join('');
    if(html===listed) return; listed=html;
    roll.innerHTML=html+html;  /* twice, so the loop has no gap */
    roll.style.animationDuration=Math.max(20,roll.offsetHeight/2/11)+'s';  /* steady reading speed */
    crt.href='/show/'+slugOfShow(list[0].s)+'/';
    crt.setAttribute('aria-label','Next on air: '+list[0].s.title+' at '+list[0].s.start);
  }
  const card=el('div','lpost',document.querySelector('.h-copy')); card.hidden=true;
  const slugOfShow=s=>String(s.title||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  let shown='';
  async function update(){
    comingUp();
    const n=nowNbo(), cur=data.slots.find(x=>slotActive(x,n));
    if(!KUDB.enabled||document.hidden) return;
    try{
      const p=cur&&(await KUDB.rest('show_posts?show_slug=eq.'+slugOfShow(cur)+'&select=*&order=created_at.desc&limit=1'))[0];
      if(!p){ card.hidden=true; shown=''; return; }
      let voted=false; try{ voted=!!localStorage.getItem('ku_v'+p.id); }catch(e){}
      const v=p.kind==='poll'&&voted?(await KUDB.rest('rpc/poll_counts',{method:'POST',body:{s:p.show_slug}})).filter(x=>x.post_id===p.id):[];
      const sig=JSON.stringify([p.id,voted,v]); if(sig===shown) return; shown=sig; card.hidden=false;
      const total=v.reduce((a,x)=>a+ +x.n,0);
      card.innerHTML='<b>'+esc(p.body.slice(0,160))+'</b>'
        +(p.kind==='poll'?p.options.map((o,i)=>'<button class="btn small" data-v="'+i+'" '+(voted?'disabled':'')+'>'+esc(o)+(total?' '+Math.round(100*(+(v.find(x=>x.choice===i)||{}).n||0)/total)+'%':'')+'</button>').join(''):'')
        +'<a href="/show/'+esc(p.show_slug)+'/" target="_blank" style="text-decoration:underline">Join in on the show page</a>';
      card.onclick=async e=>{ const b=e.target.closest('[data-v]'); if(!b) return; b.disabled=true;
        let id; try{ id=localStorage.getItem('ku_voter')||Math.random().toString(36).slice(2); localStorage.setItem('ku_voter',id); }catch(x){ id=Math.random().toString(36).slice(2); }
        try{ await KUDB.rest('show_votes',{method:'POST',prefer:'return=minimal',body:{post_id:p.id,voter:id,choice:+b.dataset.v}}); }
        catch(x){ if(!/duplicate/i.test(x.message)){ b.disabled=false; return; } }
        try{ localStorage.setItem('ku_v'+p.id,1); }catch(x){} update(); };
    }catch(e){}
  }
  update(); setInterval(update,5000);
  loadNotes(); setInterval(loadNotes,60000);
})();
