/* home page: next show in the player, bars behind the hero picture, live post or poll of the on-air show */
(function(){
  const el=(t,c,p)=>{ const e=document.createElement(t); if(c) e.className=c; if(p) p.appendChild(e); return e; };
  const st=el('style','',document.head);
  st.textContent='.nx{display:block;margin-top:4px;font-weight:800;font-size:15px;color:#f2b705}'
    +'.artbars{position:absolute;right:0;bottom:0;width:52%;height:75%;display:flex;align-items:flex-end;gap:5px;pointer-events:none;-webkit-mask-image:linear-gradient(90deg,transparent,#000 18%,#000 85%,transparent);mask-image:linear-gradient(90deg,transparent,#000 18%,#000 85%,transparent)}'
    +'.artbars i{flex:1;transform-origin:bottom;border-radius:4px 4px 0 0;background:linear-gradient(0deg,rgba(242,183,5,.75),rgba(255,138,0,.3) 50%,transparent);animation:ab 2.6s ease-in-out infinite}'
    +'.hero2:has(.dock.playing) .artbars i{animation-duration:.9s}.h-art{z-index:1}'
    +'@keyframes ab{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1)}}@media(max-width:800px){.artbars{width:100%;height:40%}}@media(prefers-reduced-motion:reduce){.artbars i{animation:none}}'
    +'.lpost[hidden],.nx[hidden]{display:none}.lpost{margin-top:16px;max-width:520px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:#fff;display:grid;gap:8px}.lpost button{text-align:left}';
  const bars=el('div','artbars',document.querySelector('.h-main'));
  for(let i=0;i<40;i++){ const b=el('i','',bars); b.style.height=Math.round(30+55*Math.sin(Math.PI*(i+.5)/40)+(i*37%15))+'%'; b.style.animationDelay=-(i*7%13)/8+'s'; }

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
