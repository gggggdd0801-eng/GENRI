'use strict';
const $=(s,root=document)=>root.querySelector(s);
const view=$('#view');
const toast=$('#toast');
const dialog=$('#confirm-dialog');
const lex=new Intl.Collator('ja',{numeric:true,sensitivity:'base'});
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const iconPaths={
 photo:'<path d="M4 6.5h4l1.8-2h4.4L16 6.5h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>',
 text:'<path d="M4 5.5h16M4 11h12M4 16.5h8M17 15.5l3.5 3.5"/><circle cx="16.4" cy="14.8" r="3.1"/>',
 tool:'<path d="m6 15 8-8 3 3-8 8H6zM11 10l3 3M5 19h14"/>'
};
const icon=(name)=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">${iconPaths[name]}</svg>`;
const heroArt=`<svg class="hero-art" aria-hidden="true" viewBox="0 0 245 200">
<g fill="none" stroke="#8cb5a0" stroke-width=".75" stroke-dasharray="3 4"><path d="M77 16v168M137 16v168M197 16v168M49 52h178M49 104h178M49 155h178"/><circle cx="151" cy="96" r="64"/><circle cx="151" cy="96" r="81"/></g>
<g fill="#1c4739" stroke="#b7d4bf" stroke-width="1.2" stroke-linejoin="round"><path d="m78 104 74-44 74 39-75 47z"/><path d="m78 83 74-44 74 39-75 47z"/><path d="m78 62 74-44 74 39-75 47z"/><path d="m104 62 48-28 47 24-48 30z" stroke="#7ab595"/><path d="m119 63 33-21 31 16-32 20Z" stroke="#7ab595"/></g>
<g fill="#b2d0ba" font-family="monospace" font-size="7" letter-spacing="1.1"><text x="76" y="166">FIG. 01</text><text x="76" y="179">LAYER / PRINCIPLE</text></g></svg>`;
const fields={
 summary:'製品の概要',mechanism:'原理・仕組み',effect:'効果の理由',usage:'効果的な使い方',
 limits:'限界・注意点',knowledge:'関連する科学知識',related:'関連する道具・製品',price:'価格の記録',note:'個人メモ'
};
let rows=[], busy=false, unavailable=false, current='', draft=null, toastTimer, loadSeq=0;
const filters={search:'',category:'',sort:'recent',favorite:false};
let channel=null;
try{if(typeof BroadcastChannel==='function')channel=new BroadcastChannel('genri-personal-catalog-changes');}catch{}
const keyOf=r=>r.id;
function status(text){
  clearTimeout(toastTimer);toast.textContent=text;toast.hidden=!text;
  if(text)toastTimer=setTimeout(()=>{toast.hidden=true;},6900);
}
function storageError(text){
  unavailable=!!text;
  const n=$('#storage-banner');n.hidden=!text;n.textContent=text||'';
}
function formatError(error,fallback){
  if(error?.code==='invalid'||error?.code==='storage'||error?.code==='conflict') return error.message;
  if(error?.name==='QuotaExceededError')return '端末内の保存容量が不足しています。入力は残しています。';
  return fallback;
}
async function refresh(){
  const seq=++loadSeq;
  try{
    const items=await GENRI.list();
    if(seq!==loadSeq)return false;
    rows=items;storageError('');return true;
  }catch(e){
    if(seq!==loadSeq)return false;
    storageError(formatError(e,'図鑑を読み込めません。記録が消えたとは限らないので、サイトデータは削除しないでください。'));
    return false;
  }
}
async function sync(){
  if(draft||busy)return;
  const focused=document.activeElement;
  await refresh();
  if(draft||busy)return;
  // Preserve a live search field and caret across updates from another window.
  if(current==='#library'&&focused===document.activeElement&&focused?.id==='q'){
    renderResults();
  }else render(current||'#home',false);
}
if(channel)channel.onmessage=sync;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void sync();});
function ordered(items,mode='recent'){
  return items.slice().sort((a,b)=>{
    if(mode==='name')return lex.compare(normalize(a.name),normalize(b.name))||b.createdAt.localeCompare(a.createdAt);
    return (mode==='updated'?b.updatedAt.localeCompare(a.updatedAt):b.createdAt.localeCompare(a.createdAt))||a.id.localeCompare(b.id);
  });
}
const recentDate=value=>new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium'}).format(new Date(value));
const shortInfo=r=>[r.maker,r.model].filter(Boolean).join(' / ');
const categoryOptions=(value,all=false)=>(all?'<option value="">すべて</option>':'')+
  GENRI.categories.map(c=>`<option${c===value?' selected':''}>${esc(c)}</option>`).join('');
const thumb=r=>r.photo?`<img class="thumb" src="${esc(r.photo)}" alt="" loading="lazy" width="54" height="54">`:`<span class="thumb placeholder" aria-hidden="true">${icon('tool')}</span>`;
function entry(r){return `<article class="entry"><a class="entry-link" href="#detail/${r.id}">${thumb(r)}<span>
  <strong>${esc(r.name)}</strong><small>${esc(r.category)}${shortInfo(r)?' · '+esc(shortInfo(r)):''}</small></span>
  </a><button type="button" class="fav" data-fav="${r.id}" aria-label="${r.favorite?'お気に入りから外す':'お気に入りにする'}：${esc(r.name)}" aria-pressed="${r.favorite}">${r.favorite?'★':'☆'}</button></article>`;}
function empty(title,text){return `<div class="empty"><p class="kicker">INDEX</p><h3>${esc(title)}</h3><p class="muted">${esc(text)}</p></div>`;}
function home(){
 return `<section class="hero">${heroArt}<p class="kicker">GENRI / PERSONAL TOOL ATLAS</p>
    <h1>道具に使われるのではなく、<br>道具を使う。</h1><p>身近な道具のしくみを、自分の言葉で残す。</p></section>
  <section aria-labelledby="add-title"><div class="section-head"><h2 id="add-title">道具を登録</h2></div>
    <div class="register-grid">
      <a class="action-tile" href="#new-photo"><span class="tile-icon">${icon('photo')}</span><span><strong>写真から登録</strong><small>撮影・写真ライブラリ</small></span><span class="arrow" aria-hidden="true">›</span></a>
      <a class="action-tile" href="#new"><span class="tile-icon">${icon('text')}</span><span><strong>品番・商品名で登録</strong><small>分かる項目だけ手入力</small></span><span class="arrow" aria-hidden="true">›</span></a>
    </div></section>
  <section aria-labelledby="recent-title"><div class="section-head"><h2 id="recent-title">最近登録した道具 <span class="stat"><strong>${rows.length}</strong> 件</span></h2><a href="#library">図鑑を見る ›</a></div>
    ${rows.length?`<div class="result-grid">${ordered(rows).slice(0,4).map(entry).join('')}</div>`:empty('まだ図鑑は空です','製品名だけでも登録できます。原理や出典は、分かったときに追記できます。')}</section>`;
}
function library(){
 return `<div class="section-head"><h1>マイ道具図鑑</h1><a href="#new" class="button secondary">＋ 登録</a></div>
   <div class="sheet filters">
   <label class="label" for="q">図鑑内を検索<input type="search" id="q" value="${esc(filters.search)}" placeholder="製品名・メーカー・品番など" autocomplete="off"></label>
   <div class="filter-row"><label class="label" for="by-category">カテゴリー<select id="by-category">${categoryOptions(filters.category,true)}</select></label>
   <label class="label" for="by-sort">並び順<select id="by-sort">
     ${[['recent','登録が新しい順'],['name','名前順'],['updated','更新が新しい順']].map(([id,label])=>`<option value="${id}"${id===filters.sort?' selected':''}>${label}</option>`).join('')}
   </select></label></div>
   <label class="favorite-filter"><input type="checkbox" id="fav-filter"${filters.favorite?' checked':''}>お気に入りのみ</label>
   </div><p class="count-row" id="result-count" aria-live="polite"></p><div id="results" class="result-grid"></div>`;
}
function renderResults(){
  const display=$('#results');if(!display)return;
  const words=normalize(filters.search).trim().split(/\s+/).filter(Boolean);
  const found=ordered(rows.filter(r=>{
    const value=normalize([r.name,r.maker,r.model,r.category,r.summary,r.mechanism,r.note].join(' '));
    return (!filters.category||r.category===filters.category)&&(!filters.favorite||r.favorite)&&words.every(q=>value.includes(q));
  }),filters.sort);
  $('#result-count').textContent=rows.length===found.length?`全 ${rows.length} 件`:`全 ${rows.length} 件中 ${found.length} 件`;
  display.innerHTML=found.length?found.map(entry).join(''):empty(rows.length?'見つかりませんでした':'まだ道具が登録されていません',rows.length?'入力や絞り込み条件を変えてください。':'ホームまたは右上の「登録」から追加できます。');
}
function detail(r){
 const all=Object.entries(fields).filter(([key])=>r[key]);
 const photo=r.photo?`<img class="cover" src="${esc(r.photo)}" alt="登録した製品写真">`:'';
 return `<a class="back" href="#library">‹ 図鑑に戻る</a><div class="detail-hero">
  ${photo}<p class="kicker">CATALOG ENTRY</p><h1>${esc(r.name)}</h1>
  <span class="tag">${esc(r.category)}</span><p class="muted">${esc(shortInfo(r)||'メーカー・品番は未登録')}</p>
  <small class="muted">更新 ${recentDate(r.updatedAt)} ／ 手入力の記録</small>
  <div class="detail-actions"><a class="button secondary" href="#edit/${r.id}">編集</a>
   <button class="button secondary" data-fav="${r.id}" aria-pressed="${r.favorite}">${r.favorite?'★ お気に入り済み':'☆ お気に入り'}</button>
   <button class="button danger" id="delete-item" data-id="${r.id}">削除</button></div></div>
  <div class="detail-list">
  ${all.map(([key,label])=>`<section class="sheet"><h2>${label}<small class="from">手入力</small></h2><p>${esc(r[key])}</p></section>`).join('')}
  ${r.sources.length?`<section class="sheet"><h2>出典<small class="from">手入力</small></h2><ul>
    ${r.sources.map(ref=>`<li><a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">${esc(ref.title||new URL(ref.url).hostname)}</a></li>`).join('')}
    </ul></section>`:''}</div>
  ${!all.length&&!r.sources.length?`<div class="details-empty">${empty('原理・メモは未記録です','「編集」から仕組みや使い方、出典を追記できます。')}</div>`:''}`;
}
const input=(key,label,value,placeholder='',required=false)=>`<label class="label">${label}<input name="${key}" value="${esc(value||'')}" maxlength="${GENRI.limits[key]}" placeholder="${esc(placeholder)}"${required?' required':''}></label>`;
const area=(key,value)=>`<label class="label">${fields[key]}<textarea name="${key}" maxlength="${GENRI.limits[key]}"${key==='price'?' placeholder="例：2026-12-10、税込 ¥12,800（店舗名）"':''}>${esc(value||'')}</textarea></label>`;
const photoInner=value=>value?`<img src="${esc(value)}" alt="登録する写真のプレビュー">`:`<div>${icon('photo')}<p class="help">必要なら写真を1枚追加できます。</p></div>`;
const sourceRow=(ref={})=>`<div class="source-row">
  <label class="label">出典名<input class="ref-title" maxlength="100" value="${esc(ref.title||'')}" placeholder="例：メーカー取扱説明書"></label>
  <label class="label">出典URL<input class="ref-url" maxlength="2048" inputmode="url" autocomplete="off" placeholder="https://…" value="${esc(ref.url||'')}"></label>
  <button class="button secondary remove-source" type="button">この出典欄を外す</button></div>`;
function editor(r,photoFirst){
 const photoBlock=`<section class="group" aria-labelledby="photo-heading"><h2 id="photo-heading">製品写真</h2>
  <div id="photo-preview" class="photo-preview">${photoInner(r?.photo)}</div>
  <div class="photo-actions">
   <input id="camera-file" type="file" accept="image/*" capture="environment" hidden>
   <input id="photo-file" type="file" accept="image/*" hidden>
   <button class="button secondary" type="button" id="camera-pick">${icon('photo')}撮影</button>
   <button class="button secondary" type="button" id="photo-pick">写真を選ぶ</button>
   <button class="button secondary" type="button" id="photo-remove"${r?.photo?'':' hidden'}>写真を外す</button>
  </div><p class="help" id="photo-status" role="status"></p></section>`;
 const basics=`<section class="group" aria-labelledby="basics-heading"><h2 id="basics-heading">基本情報</h2>
  ${input('name','製品名（必須）',r?.name,'例：ノンフライヤー',true)}
  <div class="form-row">${input('maker','メーカー',r?.maker,'例：メーカー名')}${input('model','型番・品番',r?.model,'例：ABC-100')}</div>
  <label class="label">カテゴリー<select name="category">${categoryOptions(r?.category||'その他')}</select></label></section>`;
 return `<a class="back" href="${r?'#detail/'+r.id:'#home'}">‹ 戻る</a>
 <div class="form-head"><p class="kicker">${r?'EDIT ENTRY':'NEW ENTRY'}</p><h1>${r?'道具を編集':'新しい道具を登録'}</h1>
 <p class="muted">v0.1は手動入力です。製品名以外は空欄でも保存できます。</p></div>
 <form id="editor" class="form-stack"><p id="form-error" class="error" role="alert" hidden></p>
 ${photoFirst?photoBlock+basics:basics+photoBlock}
 <section class="group"><details${r&&Object.keys(fields).some(k=>r[k])?' open':''}><summary>原理・使い方・メモを記録</summary><div>
   ${['summary','mechanism','effect','usage','limits','knowledge','related','price','note'].map(k=>area(k,r?.[k])).join('')}
   <p class="help">価格は手入力の記録です。相場の自動取得はまだありません。</p></div></details></section>
 <section class="group"><details${r?.sources.length?' open':''}><summary>出典リンクを記録</summary><div>
    <div id="source-list" class="sources">${(r?.sources.length?r.sources:[{}]).map(sourceRow).join('')}</div>
    <button class="button secondary" type="button" id="add-source">＋ 出典を追加</button></div></details></section>
 <div class="form-footer"><a class="button secondary" href="${r?'#detail/'+r.id:'#home'}">キャンセル</a><button class="button primary" id="save-record" type="submit">保存</button></div></form>`;
}
function settings(){
 return `<div class="section-top"><p class="kicker">SETTINGS / LOCAL DATA</p><h1>データと設定</h1><p class="muted">記録はこの端末のこのブラウザに保存します。同期はありません。</p></div>
 <div class="settings-grid"><section class="sheet"><h2>バックアップ</h2>
  <p class="muted">写真とメモを含むJSONを保存できます。たまに「ファイル」など別の場所へコピーしておくと安心です。</p>
  <div class="inline-tools"><button id="export-data" class="button primary">書き出す</button>
   <button id="import-data" class="button secondary">追加で復元</button><input type="file" id="backup-file" accept="application/json,.json" hidden></div>
  <p class="help">復元は未登録の記録だけ追加します。今の記録は上書きしません。</p></section>
 <section class="sheet"><h2>iPhoneで使う</h2><p class="muted">公開後は、Safariの共有メニューから「ホーム画面に追加」でアプリのように開けます。</p>
 <p class="muted">Safariのタブとホーム画面版で記録が別になることがあります。使う入口を決め、切り替えるときは先にバックアップを取ってください。</p></section>
 <section class="sheet"><h2>GENRI v0.1</h2><p class="muted">この版は手動登録と自分の図鑑づくりが中心です。</p>
 <ul class="muted"><li>次の版：品番検索と出典をつけた原理解説</li><li>その後：写真識別、価格の比較・更新、関連知識と復習</li></ul></section></div>`;
}
function render(hash,moveFocus=true){
  current=hash;
  const [,rawId]=hash.split('/');
  const isDetail=hash.startsWith('#detail/'), isEdit=hash.startsWith('#edit/');
  const record=(isDetail||isEdit)&&GENRI.isId(rawId)?rows.find(r=>r.id===rawId):null;
  const isNew=hash==='#new'||hash==='#new-photo';
  const active=(isDetail||isEdit||hash==='#library')?'library':hash==='#settings'?'settings':'home';
  for(const id of ['home','library','settings']){
    const tab=$('#tab-'+id);if(active===id)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
  }
  if((isDetail||isEdit)&&!record){
    view.innerHTML=`<a class="back" href="#library">‹ 図鑑に戻る</a>${empty('見つかりません','この記録は現在の図鑑にありません。')}`;
  }else if(hash==='#library'){
    view.innerHTML=library();renderResults();
    $('#q').oninput=e=>{filters.search=e.target.value;renderResults();};
    $('#by-category').onchange=e=>{filters.category=e.target.value;renderResults();};
    $('#by-sort').onchange=e=>{filters.sort=e.target.value;renderResults();};
    $('#fav-filter').onchange=e=>{filters.favorite=e.target.checked;renderResults();};
  }else if(isDetail)view.innerHTML=detail(record);
  else if(isEdit||isNew){
    if(unavailable) view.innerHTML=`<a class="back" href="#home">‹ ホーム</a>${empty('記録を保存できません','図鑑の読み込みを確認してから開き直してください。')}`;
    else {view.innerHTML=editor(record,hash==='#new-photo');wireEditor(record);}
  }else if(hash==='#settings'){view.innerHTML=settings();wireSettings();}
  else view.innerHTML=home();
  if(moveFocus){window.scrollTo(0,0);view.focus({preventScroll:true});}
}
function visit(hash,{pushed=false,force=false}={}){
 if(!hash)hash='#home';
 if(busy&&!force)return false;
 if(draft?.dirty&&!force&&!window.confirm('保存していない入力を破棄しますか？'))return false;
 draft=null;
 if(!pushed&&hash!==location.hash)history.pushState(null,'',hash);
 render(hash);
 return true;
}
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#"]');
 if(a){e.preventDefault();if(a.getAttribute('href')!==current)visit(a.getAttribute('href'));return;}
 const fav=e.target.closest('[data-fav]');if(fav)void toggleFavorite(fav.dataset.fav);
 const del=e.target.closest('#delete-item');if(del)void removeRecord(del.dataset.id);
});
window.addEventListener('hashchange',()=>{
 if(location.hash===current)return;
 if(!visit(location.hash,{pushed:true}))history.replaceState(null,'',current);
});
function updateRows(record){
 const i=rows.findIndex(x=>x.id===record.id);
 if(i<0)rows.push(record);else rows[i]=record;
}
async function toggleFavorite(id){
 const record=rows.find(r=>r.id===id);
 if(!record||busy||unavailable)return;
 busy=true;
 try{
   const changed=await GENRI.write({...record,favorite:!record.favorite,rev:GENRI.id(),updatedAt:new Date().toISOString()},record.rev);
   updateRows(changed);channel?.postMessage('changed');
   if(current==='#library')renderResults();else render(current,false);
   const btn=$(`[data-fav="${id}"]`);btn?.focus({preventScroll:true});
   status(changed.favorite?'お気に入りに追加しました。':'お気に入りから外しました。');
 }catch(e){await refresh();render(current,false);status(e?.code==='conflict'?'別の画面で記録が更新されました。内容を確認してください。':formatError(e,'お気に入りを変更できませんでした。'));}
 finally{busy=false;}
}
function ask(title,text,label){
 if(typeof dialog.showModal!=='function')return Promise.resolve(window.confirm(text));
 if(dialog.open)return Promise.resolve(false);
 $('#confirm-title').textContent=title;$('#confirm-text').textContent=text;$('#confirm-action').textContent=label;
 dialog.returnValue='';
 return new Promise(resolve=>{
   dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'),{once:true});
   dialog.showModal();
 });
}
async function removeRecord(id){
 const record=rows.find(r=>r.id===id);
 if(!record||busy||unavailable)return;
 const agreed=await ask('この道具を削除？',`「${record.name}」を図鑑から削除します。写真とメモも削除されます。`,'削除する');
 if(!agreed||busy)return;
 busy=true;
 try{
   await GENRI.write(record,record.rev,true);
   rows=rows.filter(r=>r.id!==id);channel?.postMessage('changed');visit('#library',{force:true});status('削除しました。');
 }catch(e){await refresh();render(current,false);status(e?.code==='conflict'?'別の画面で記録が更新されたため、削除しませんでした。':formatError(e,'削除できませんでした。'));}
 finally{busy=false;}
}
async function shrinkPhoto(file){
 if(file.size>35*1024*1024)throw new Error('35MB以下の写真を選んでください。');
 const src=URL.createObjectURL(file);
 try{
  const img=new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('写真を開けません。JPEGやPNGなど、別の写真を選んでください。'));img.src=src;});
  if(!img.naturalWidth||!img.naturalHeight)throw new Error('写真を開けません。');
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('写真を処理できません。');
  for(const [max,quality] of [[1100,.82],[900,.72],[700,.62],[480,.55]]){
    const scale=Math.min(max/Math.max(img.naturalWidth,img.naturalHeight),1);
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const result=canvas.toDataURL('image/jpeg',quality);
    if(result.length<=GENRI.maxPhoto&&result.startsWith('data:image/jpeg;base64,'))return result;
  }
  throw new Error('写真を小さくできませんでした。別の写真を選んでください。');
 }finally{URL.revokeObjectURL(src);}
}
function wireEditor(record){
 const f=$('#editor'), err=$('#form-error'), photoStatus=$('#photo-status');
 const s={record,photo:record?.photo||'',dirty:false,photoRun:0,photoBusy:false};
 draft=s;
 function formError(text){err.hidden=!text;err.textContent=text;if(text)err.scrollIntoView({block:'nearest'});}
 function showPhoto(){
  $('#photo-preview').innerHTML=photoInner(s.photo);
  $('#photo-remove').hidden=!s.photo;
 }
 f.oninput=()=>{s.dirty=true;};
 $('#camera-pick').onclick=()=>$('#camera-file').click();
 $('#photo-pick').onclick=()=>$('#photo-file').click();
 for(const id of ['camera-file','photo-file'])$('#'+id).onchange=async e=>{
   const file=e.currentTarget.files[0];e.currentTarget.value='';
   if(!file||busy)return;
   const run=++s.photoRun;s.photoBusy=true;$('#save-record').disabled=true;
   photoStatus.textContent='写真を整えています…';
   try{
    const result=await shrinkPhoto(file);
    if(draft!==s||run!==s.photoRun)return;
    s.photo=result;s.dirty=true;showPhoto();photoStatus.textContent='写真を追加しました。';
   }catch(error){if(draft===s&&run===s.photoRun)photoStatus.textContent=error?.message||'写真を追加できませんでした。';}
   finally{if(draft===s&&run===s.photoRun){s.photoBusy=false;$('#save-record').disabled=false;}}
 };
 $('#photo-remove').onclick=()=>{
   s.photoRun++;s.photoBusy=false;s.photo='';s.dirty=true;$('#save-record').disabled=false;showPhoto();photoStatus.textContent='写真を外しました。';
 };
 const sources=$('#source-list'), sourceAdd=$('#add-source');
 const updateSourceButton=()=>{sourceAdd.disabled=sources.children.length>=8;};
 sourceAdd.onclick=()=>{if(sources.children.length>=8)return;sources.insertAdjacentHTML('beforeend',sourceRow());s.dirty=true;updateSourceButton();$('.ref-title',sources.lastElementChild)?.focus();};
 sources.onclick=e=>{const button=e.target.closest('.remove-source');if(button){button.closest('.source-row').remove();s.dirty=true;updateSourceButton();sourceAdd.focus();}};
 updateSourceButton();
 f.onsubmit=async e=>{
   e.preventDefault();if(busy||s.photoBusy||unavailable)return;
   const form=Object.fromEntries(new FormData(f));
   if(!form.name?.trim()){formError('製品名を入力してください。');return;}
   const refs=[];
   for(const element of sources.children){
     const title=$('.ref-title',element).value.trim(), typed=$('.ref-url',element).value.trim();
     if(!title&&!typed)continue;
     const url=GENRI.url(typed);
     if(!url){element.closest('details').open=true;formError('出典のURLは http:// または https:// から始めてください。');$('.ref-url',element).focus();return;}
     refs.push({title,url});
   }
   formError('');
   const now=new Date().toISOString();
   const next={...form,id:record?.id||GENRI.id(),rev:GENRI.id(),createdAt:record?.createdAt||now,updatedAt:now,
     photo:s.photo,favorite:record?.favorite||false,sources:refs};
   busy=true;$('#save-record').disabled=true;
   try{
     const result=await GENRI.write(next,record?.rev??null);
     updateRows(result);channel?.postMessage('changed');visit('#detail/'+result.id,{force:true});status('図鑑に保存しました。');
   }catch(error){formError(formatError(error,'保存できませんでした。入力はこの画面に残っています。'));}
   finally{busy=false;if(draft===s)$('#save-record').disabled=false;}
 };
}
function downloadJson(payload){
 const target=new Blob([JSON.stringify(payload)],{type:'application/json'});
 const href=URL.createObjectURL(target), link=document.createElement('a');
 link.href=href;link.download='GENRI-'+new Date().toLocaleDateString('sv-SE')+'.json';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(href),60000);
}
function wireSettings(){
 $('#export-data').onclick=async()=>{
   if(busy||unavailable)return;
   busy=true;
   try{const records=await GENRI.list();downloadJson({format:'genri',version:1,exportedAt:new Date().toISOString(),records});status('書き出したJSONは「ファイル」などで確認できます。');}
   catch(e){status(formatError(e,'バックアップを作成できませんでした。'));}
   finally{busy=false;}
 };
 $('#import-data').onclick=()=>{if(!busy&&!unavailable)$('#backup-file').click();};
 $('#backup-file').onchange=async e=>{
   const file=e.currentTarget.files[0];e.currentTarget.value='';
   if(!file||busy||unavailable)return;
   if(file.size>GENRI.maxBackup){status('この版で一度に復元できるファイルの上限は90MBです。');return;}
   busy=true;
   try{
     const incoming=GENRI.decodeBackup(JSON.parse(await file.text()));
     const old=new Set((await GENRI.list()).map(keyOf)), added=incoming.filter(r=>!old.has(r.id)).length;
     const confirmed=await ask('バックアップから追加？',
        `追加する記録：${added}件\nすでにある記録：${incoming.length-added}件（追加・上書きしません）`,'追加する');
     if(!confirmed)return;
     const result=await GENRI.merge(incoming);
     await refresh();channel?.postMessage('changed');
     status(`${result.added}件を追加しました。重複した${result.skipped}件はそのままです。`);
   }catch(e){status(formatError(e,'バックアップを読み込めません。既存の記録は変更していません。'));}
   finally{busy=false;}
 };
}
(async()=>{
 await refresh();
 if(!location.hash)history.replaceState(null,'','#home');
 render(location.hash,false);
 if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
})();
