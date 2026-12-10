/* Larawan of Memories - isolated public wall and upload feature */
(() => {
  if (window.LarawanMemories) return;

  const PROHIBITED = ["fuck","shit","bitch","asshole","bastard","dick","pussy","cunt","slut","whore","nigger","retard","spam"];
  const LOCAL_KEY = "larawan-memories";

  function create(element, className, text) { const node=document.createElement(element); if(className)node.className=className; if(text!=null)node.textContent=text; return node; }
  function escapeHtml(value){const div=document.createElement("div");div.textContent=value||"";return div.innerHTML}

  function navButton(){
    const header=document.querySelector(".site-header"); if(!header||document.querySelector("#memories-nav-button"))return;
    let actions=header.querySelector(".header-actions");
    if(!actions){actions=create("div","header-actions");header.append(actions)}
    const button=create("button","button button-light memories-nav-button"); button.id="memories-nav-button"; button.type="button"; button.textContent="Larawan of Memories";
    button.addEventListener("click",()=>{location.hash="memories"}); actions.append(button);
  }

  function modal(){
    if(document.querySelector("#memory-modal"))return;
    const overlay=create("div","memory-modal"); overlay.id="memory-modal"; overlay.hidden=true; overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");overlay.setAttribute("aria-labelledby","memory-modal-title");
    overlay.innerHTML=`<div class="memory-modal-card"><div class="memory-preview-wrap"><img id="memory-preview-image" alt="Generated Larawan photo strip preview"></div><form class="memory-form" id="memory-form"><h2 id="memory-modal-title">Larawan of Memories</h2><label for="memory-message">MESSAGE / MEMORY</label><textarea id="memory-message" maxlength="200" placeholder="Write a note for the back of the photo..."></textarea><p class="memory-char-count"><span id="memory-char-count">0</span>/200</p><label for="memory-author">NAME / FROM <span>(optional)</span></label><input id="memory-author" type="text" maxlength="60" placeholder="Anonymous"><div class="memory-form-actions"><button class="button button-accent" id="memory-submit" type="submit">Submit &amp; View Wall</button><button class="button button-light" id="memory-cancel" type="button">Cancel</button></div><p class="memory-form-status" id="memory-form-status" role="status"></p></form></div>`;
    document.body.append(overlay);
    const message=overlay.querySelector("#memory-message"),count=overlay.querySelector("#memory-char-count");
    message.addEventListener("input",()=>count.textContent=String(message.value.length));
    overlay.querySelector("#memory-cancel").addEventListener("click",closeModal);
    overlay.addEventListener("click",event=>{if(event.target===overlay)closeModal()});
    overlay.querySelector("#memory-form").addEventListener("submit",submitMemory);
  }

  function openModal(){
    const strip=document.querySelector("#photo-strip"); if(!strip||!strip.width)return;
    modal(); const overlay=document.querySelector("#memory-modal");
    strip.toBlob(blob=>{if(!blob)return;window.__larawanMemoryBlob=blob;document.querySelector("#memory-preview-image").src=URL.createObjectURL(blob)},"image/jpeg",.7);
    overlay.hidden=false;document.querySelector("#memory-message").focus();
  }
  function closeModal(){const overlay=document.querySelector("#memory-modal");if(overlay){overlay.hidden=true} }

  function addPostButton(){
    const actions=document.querySelector(".result-actions"); if(!actions||document.querySelector("#post-memory-button"))return;
    const button=create("button","button button-light post-memory-button");button.id="post-memory-button";button.type="button";button.textContent="Post to Larawan of Memories";
    button.addEventListener("click",openModal);actions.append(button);
  }

  function supabaseConfig(){
    const metaUrl=document.querySelector('meta[name="supabase-url"]')?.content;const metaKey=document.querySelector('meta[name="supabase-anon-key"]')?.content;
    return window.LARAWAN_SUPABASE_CONFIG?.url&&window.LARAWAN_SUPABASE_CONFIG?.anonKey?window.LARAWAN_SUPABASE_CONFIG:{url:metaUrl,anonKey:metaKey};
  }
  async function ensureSupabase(){
    const config=supabaseConfig();if(!config.url||!config.anonKey)return null;
    if(window.supabase?.createClient)return window.supabase.createClient(config.url,config.anonKey);
    await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";s.onload=resolve;s.onerror=()=>reject(new Error("Could not load Supabase."));document.head.append(s)});
    return window.supabase.createClient(config.url,config.anonKey);
  }

  function suspicious(text){const normalized=text.toLowerCase().replace(/[^a-z0-9]/g,"");return PROHIBITED.some(word=>normalized.includes(word)||text.toLower?.().includes(word))}
  function localItems(){try{return JSON.parse(localStorage.getItem(LOCAL_KEY)||"[]")}catch{return[]}}

  async function submitMemory(event){
    event.preventEvent?.();event.preventDefault();
    const message=document.querySelector("#memory-message");const author=document.querySelector("#memory-author");const status=document.querySelector("#memory-form-status");const submit=document.querySelector("#memory-submit");
    const note=message.value.trim();const name=author.value.trim()||"Anonymous";
    status.classList.remove("is-error");
    if(!note){status.textContent="Please write a short memory.";status.classList.add("is-error");return}
    if(suspicious(note)||suspicious(name)){status.textContent="Please remove inappropriate or spam language.";status.classList.add("is-error");return}
    submit.disabled=true;status.textContent="Preparing your photo…";
    try{
      const strip=document.querySelector("#photo-strip");
      const jpegBlob=await new Promise((resolve,reject)=>strip.toBlob(blob=>blob?resolve(blob):reject(new Error("Could not compress the photo.")),"image/jpeg",.7));
      const now=new Date().toISOString();let imageUrl="";
      const client=await ensureSupabase();
      if(client){
        const fileName=`${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
        const {error:uploadError}=await client.storage.from("memories").upload(fileName,jpegBlob,{contentType:"image/jpeg",cacheControl:"3600",upsert:false});if(uploadError)throw uploadError;
        const {data}=client.storage.from("memories").getPublicUrl(fileName);imageUrl=data.publicUrl;
        const {error:insertError}=await client.from("memories").insert([{image_url:imageUrl,message:note,author:name,created_at:now}]);if(insertError)throw insertError;
      }else{
        imageUrl=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(jpegBlob)});
        const items=localItems();items.unshift({image_url:imageUrl,message:note,author:name,created_at:now});localStorage.setItem(LOCAL_KEY,JSON.stringify(items.slice(0,100)));
      }
      closeModal();location.hash="memories";await renderWall();
    }catch(error){status.textContent=error.message||"The photo could not be posted. Please try again.";status.classList.add("is-error")}
    finally{submit.disabled=false}
  }

  function wall(){
    if(document.querySelector("#memory-wall"))return;
    const wall=create("section","memory-wall");wall.id="memory-wall";wall.hidden=true;
    wall.innerHTML=`<header class="memory-wall-header"><h1>Larawan of Memories</h1><button class="button button-light" id="back-to-photobooth" type="button">← Back to Photobooth</button></header><main class="memory-wall-main"><p class="memory-wall-intro">Little moments, kept together.</p><div class="memory-grid" id="memory-grid"><div class="memory-empty">Loading memories…</div></div></main>`;
    document.body.append(wall);wall.querySelector("#back-to-photobooth").addEventListener("click",()=>{location.hash=""});
  }

  async function fetchMemories(){
    const client=await ensureSupabase();if(client){const {data,error}=await client.from("memories").select("image_url,message,author,created_at").order("created_at",{ascending:false});if(error)throw error;return data||[]}
    return localItems();
  }

  async function renderWall(){
    wall();const wallEl=document.querySelector("#memory-wall");wallEl.hidden=false;const grid=document.querySelector("#memory-grid");grid.innerHTML=`<div class="memory-empty">Loading memories…</div>`;
    try{
      const items=await fetchMemories();
      if(!items.length){grid.innerHTML=`<div class="memory-empty"><div><strong>No memories yet.</strong><br><span>Be the first to post a photo strip.</span></div></div>`;return}
      grid.innerHTML="";
      items.forEach(item=>{
        const date=new Intl.DateTimeFormat(undefined,{year:"numeric",month:"short",day:"numeric"}).format(new Date(item.created_at));
        const card=create("button","memory-card");card.type="button";card.setAttribute("aria-label","Flip memory photo");
        card.innerHTML=`<span class="memory-card-inner"><span class="memory-card-face memory-card-front"><img src="${escapeHtml(item.image_url)}" alt="Posted Larawan photostrip" loading="lazy"></span><span class="memory-card-face memory-card-back"><span class="memory-card-message">${escapeHtml(item.message)}</span><span class="memory-card-author">From <strong>${escapeHtml(item.author||"Anonymous")}</strong><br>${escapeHtml(date)}</span></span></span>`;
        card.addEventListener("click",()=>{card.classList.toggle("is-flipped");card.setAttribute("aria-pressed",String(card.classList.contains("is-flipped"))) });grid.append(card);
      });
    }catch(error){grid.innerHTML=`<div class="memory-empty">Could not load the wall: ${escapeHtml(error.message)}</div>`}
  }

  function syncRoute(){
    const wallEl=document.querySelector("#memory-wall");const app=document.querySelector(".app-shell");
    if(location.hash=== "#memories"){
      if(app)app.setAttribute("aria-hidden","true");renderWall();
    }else{
      if(wallEl)wallEl.hidden=true;if(app)app.removeAttribute("aria-hidden");
    }
  }

  window.LarawanMemories={openModal,renderWall};navButton();modal();addPostButton();syncRoute();window.addEventListener("hashchange",syncRoute);new MutationObserver(()=>{navButton();addPostButton()}).observe(document.body,{childList:true,subtree:true});
})();
