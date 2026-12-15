/* On air tab: post to the show, approve replies, and silent alerts for new requests and replies */
(function(){
  if(!USE_DB) return;
  const tab=document.getElementById('tLive'), box=document.createElement('div'), alertBox=document.createElement('p');
  alertBox.setAttribute('role','status'); alertBox.style.cssText='display:none;padding:10px 14px;border-radius:10px;background:#f2b705;color:#14172a;font-weight:800;cursor:pointer';
  alertBox.onclick=()=>{ alertBox.style.display='none'; }; tab.prepend(alertBox);
  box.innerHTML='<h3 style="margin:14px 0 4px">Post to listeners: <span></span></h3><form style="display:grid;gap:8px"><textarea name="body" rows="2" maxlength="1000" placeholder="Update, question or poll" required></textarea><div style="display:flex;gap:8px;flex-wrap:wrap"><select name="kind"><option value="update">Update</option><option value="question">Question</option><option value="poll">Poll</option></select><input name="options" placeholder="Poll choices, comma separated"><input type="file" name="photo" accept="image/*"><button class="btn primary">Publish</button></div></form><div></div>';
  tab.appendChild(box);
  const name=box.querySelector('span'), form=box.querySelector('form'), list=box.lastChild;
  let slug='', lastReq, seen, shown='';
  const flash=t=>{ alertBox.textContent=t+' (tap to clear)'; alertBox.style.display='block'; alertBox.animate&&alertBox.animate([{opacity:.2},{opacity:1}],{duration:500,iterations:3}); };
  async function update(){
    const allowed=['admin','host','producer'].includes(MY_ROLE); box.hidden=!allowed;
    if(!allowed||document.hidden) return;
    const n=nowNbo(), s=data.slots.find(x=>slotActive(x,n))||(nextSlot(n)||{}).slot; if(!s) return;
    slug=String(s.title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''); name.textContent=s.title;
    try{
      const newest=((await KUDB.rest('song_requests?select=id&order=date.desc&limit=1',{auth:true}))[0]||{}).id||'';
      if(lastReq!==undefined&&newest!==lastReq){ flash('New listener request'); refreshRequests(); }
      lastReq=newest;
      const posts=await KUDB.rest('show_posts?show_slug=eq.'+slug+'&select=id,kind,body,options&order=created_at.desc&limit=10');
      const waiting=posts.length?await KUDB.rest('show_replies?approved=eq.false&post_id=in.('+posts.map(p=>p.id)+')&select=*&order=created_at.asc',{auth:true}):[];
      const votes=await KUDB.rest('rpc/poll_counts',{method:'POST',body:{s:slug}});
      if(seen&&waiting.some(r=>!seen.has(r.id))) flash('New reply waiting for approval');
      seen=new Set(waiting.map(r=>r.id));
      const sig=JSON.stringify([posts,waiting,votes]); if(sig===shown) return; shown=sig;
      list.innerHTML=posts.map(p=>'<div class="row"><span>'+esc(p.body.slice(0,120))+(p.kind==='poll'?'<br><span class="hint">'+p.options.map((o,i)=>esc(o)+': '+((votes.find(v=>v.post_id===p.id&&v.choice===i)||{}).n||0)).join(', ')+'</span>':'')
        +waiting.filter(r=>r.post_id===p.id).map(r=>'<br><b>'+esc(r.name)+'</b> '+esc(r.msg)+' <button class="btn small primary" data-ok="'+r.id+'">Approve</button>').join('')+'</span><button class="btn small danger" data-del="'+p.id+'">Delete</button></div>').join('')||'<p class="hint">No posts for this show yet.</p>';
    }catch(e){ if(!shown) list.innerHTML='<p class="hint">Could not load posts: '+esc(e.message)+'</p>'; }
  }
  list.onclick=async e=>{
    const b=e.target.closest('button'); if(!b) return;
    if(b.dataset.del&&!confirm('Delete this post?')) return;
    b.disabled=true;
    try{
      if(b.dataset.ok) await KUDB.rest('show_replies?id=eq.'+b.dataset.ok,{method:'PATCH',auth:true,prefer:'return=minimal',body:{approved:true}});
      else await KUDB.rest('show_posts?id=eq.'+b.dataset.del,{method:'DELETE',auth:true,prefer:'return=minimal'});
      await update();
    }catch(x){ b.disabled=false; alert('That did not save: '+x.message); }
  };
  form.onsubmit=async e=>{
    e.preventDefault(); const f=form.elements, b=form.querySelector('button'), kind=f.kind.value;
    const options=kind==='poll'?f.options.value.split(',').map(s=>s.trim()).filter(Boolean).slice(0,4):[];
    if(!slug) return; if(kind==='poll'&&options.length<2) return alert('Add at least two choices.');
    b.disabled=true;
    try{
      const image=f.photo.files[0]?await KUDB.uploadImage(f.photo.files[0],'posts'):'';
      await KUDB.rest('show_posts',{method:'POST',auth:true,prefer:'return=minimal',body:{show_slug:slug,kind,options,image,body:f.body.value.trim(),author:await KUDB.myName()}});
      form.reset(); await update();
    }catch(x){ alert(x.message); }
    b.disabled=false;
  };
  setInterval(update,5000);
})();
