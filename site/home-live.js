/* home page: next show in the player, VU meter beside the dial, live post or poll of the on-air show */
(function(){
  const el=(t,c,p)=>{ const e=document.createElement(t); if(c) e.className=c; if(p) p.appendChild(e); return e; };
  const st=el('style','',document.head);
  st.textContent='.nx{display:block;margin-top:4px;font-weight:800;font-size:15px;color:#f2b705}'
    +'@media(max-width:800px){.h-art{display:grid}.h-art .h-photo{width:100%;max-width:330px;margin:0 auto}.hero2 .h-main{padding-bottom:0;gap:0}}'
    +'.dialrow{display:flex;align-items:center;gap:14px}.dialrow .dial{flex:1;min-width:0}@media(max-width:800px){.dialrow{flex-direction:column}.dialrow .dial{flex:none;width:100%;order:2}}'
    +'.lpost[hidden],.nx[hidden]{display:none}.lpost{margin-top:16px;max-width:520px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:#fff;display:grid;gap:8px}.lpost button{text-align:left}';
  /* VU meter sits beside the frequency dial; on phones it sits above the numbers */
  const dial=document.getElementById('dial'), meter=document.getElementById('meter');
  if(dial&&meter){ const row=el('div','dialrow'); dial.before(row); row.append(dial,meter); window.dispatchEvent(new Event('resize')); }

  const next=el('a','nx'); document.getElementById('np').after(next); next.target='_blank';
  const card=el('div','lpost',document.querySelector('.h-copy')); card.hidden=true;
  const slugOfShow=s=>String(s.title||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  let shown='';
  async function update(){
    const n=nowNbo(), nx=nextSlot(n), cur=data.slots.find(x=>slotActive(x,n));
    next.hidden=!nx;
    if(nx){ const days=Math.floor((n.mins+nx.delta)/1440);
      next.textContent='Next: '+nx.slot.title+(days===0?' at ':days===1?' tomorrow at ':' '+DAYS[(n.day+days)%7]+' at ')+nx.slot.start; next.href='/show/'+slugOfShow(nx.slot)+'/'; }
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
})();
