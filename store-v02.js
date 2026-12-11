'use strict';

const GENRI = (() => {
  const NAME = 'genri-personal-catalog';
  const TABLE = 'tools';
  const categories = Object.freeze(['家電','電子機器','工具','自動車用品','調理器具','日用品','洗剤','化粧品','医薬品','園芸用品','その他']);
  const limits = Object.freeze({name:100,maker:90,model:90,summary:650,mechanism:1600,effect:1300,usage:1300,limits:1300,
    knowledge:1000,related:1000,price:300,note:2400});
  const maxPhoto = 430000, maxBackup = 90 * 1024 * 1024;
  const isId = value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
  const id=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join('');
  const error=(code,message)=>Object.assign(new Error(message),{code});
  const dateOK=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)&&Number.isFinite(Date.parse(value));
  function url(value){
    if(typeof value!=='string'||value.length>2048)return '';
    try {
      const p=new URL(value.trim());
      return (p.protocol==='https:'||p.protocol==='http:')&&!p.username&&!p.password?p.href:'';
    }catch{return '';}
  }
  const isPhoto=s=>typeof s==='string'&&(s===''||(s.length<=maxPhoto&&/^data:image\/jpeg;base64,[a-z0-9+/]+={0,2}$/i.test(s)));
  function research(raw) {
    if (!raw || typeof raw.text!=='string' || !raw.text.trim() || raw.text.length>5200 ||
      !Array.isArray(raw.refs) || raw.refs.length>12 || !dateOK(raw.createdAt)) return null;
    const refs=[];
    for(const ref of raw.refs){
      const link=url(ref?.url);
      if(!link?.startsWith('https:') || typeof ref?.title!=='string' || ref.title.length>180 ||
         !Number.isInteger(ref.end) || ref.end<0 || ref.end>raw.text.length) return null;
      refs.push({url:link,title:ref.title,end:ref.end});
    }
    return {text:raw.text,refs,createdAt:raw.createdAt};
  }
  function item(raw) {
    if(!raw||typeof raw!=='object'||!isId(raw.id)||!isId(raw.rev)||!dateOK(raw.createdAt)||!dateOK(raw.updatedAt)||
       !categories.includes(raw.category)||typeof raw.favorite!=='boolean'||!isPhoto(raw.photo)||
       !Array.isArray(raw.sources)||raw.sources.length>8)throw error('invalid','図鑑データの形式が正しくありません。');
    const out={id:raw.id,rev:raw.rev,createdAt:raw.createdAt,updatedAt:raw.updatedAt,category:raw.category,favorite:raw.favorite,photo:raw.photo,sources:[]};
    for(const [key,max] of Object.entries(limits)){
      const value=raw[key]??'';
      if(typeof value!=='string'||value.length>max)throw error('invalid','入力できる文字数を超えています。');
      out[key]=value.trim();
    }
    if(!out.name)throw error('invalid','製品名を入力してください。');
    for(const ref of raw.sources){
      const link=url(ref?.url), title=ref?.title??'';
      if(!link||typeof title!=='string'||title.length>100)throw error('invalid','出典のURLは http:// または https:// から始めてください。');
      out.sources.push({title:title.trim(),url:link});
    }
    if(raw.research!=null){
      const result=research(raw.research);
      if(!result)throw error('invalid','調査メモの形式が正しくありません。');
      out.research=result;
    }
    return out;
  }
  function decodeBackup(data){
    if(!data||data.format!=='genri'||data.version!==1||!Array.isArray(data.records)||data.records.length>12000)
      throw error('invalid','GENRI形式のバックアップを選んでください。');
    const result=data.records.map(item), unique=new Set(result.map(x=>x.id));
    if(result.length!==unique.size)throw error('invalid','バックアップの中に重複した記録があります。');
    return result;
  }

  let database;
  function open(){
    if(database)return Promise.resolve(database);
    return new Promise((resolve,reject)=>{
      if(!('indexedDB' in globalThis)){reject(error('storage','このブラウザでは端末内保存を利用できません。'));return;}
      const r=indexedDB.open(NAME,2);
      r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(TABLE))r.result.createObjectStore(TABLE,{keyPath:'id'});};
      r.onblocked=()=>reject(error('storage','別の画面のGENRIを閉じてから開き直してください。'));
      r.onerror=()=>reject(r.error);
      r.onsuccess=()=>{
        database=r.result;
        database.onversionchange=()=>{database.close();database=null;};
        resolve(database);
      };
    });
  }
  async function list(){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(TABLE,'readonly'), req=tx.objectStore(TABLE).getAll();let rows=[];
      req.onsuccess=()=>{rows=req.result;};
      tx.oncomplete=()=>{try{resolve(rows.map(item));}catch(e){reject(e);}};
      tx.onabort=()=>reject(tx.error||error('storage','図鑑を読み込めません。'));
    });
  }
  async function write(next,expected=null,remove=false){
    const clean=item(next),db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(TABLE,'readwrite'), table=tx.objectStore(TABLE), current=table.get(clean.id);
      let reason=null;
      current.onsuccess=()=>{
        const old=current.result;
        if(expected===null ? !!old : !old||old.rev!==expected){
          reason=error('conflict','別の画面で内容が変わりました。保存せず、今の入力を残しています。');
          tx.abort();return;
        }
        if(remove)table.delete(clean.id);
        else table.put(clean);
      };
      tx.oncomplete=()=>resolve(clean);
      tx.onabort=()=>reject(reason||tx.error||error('storage','記録を保存できませんでした。'));
    });
  }
  async function merge(rows){
    const records=rows.map(item), db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(TABLE,'readwrite'), table=tx.objectStore(TABLE);
      let added=0, skipped=0;
      for(const row of records){
        const request=table.getKey(row.id);
        request.onsuccess=()=>{if(request.result===undefined){table.add(row);added++;}else skipped++;};
      }
      tx.oncomplete=()=>resolve({added,skipped});
      tx.onabort=()=>reject(tx.error||error('storage','復元を取り消しました。'));
    });
  }
  return {categories,limits,maxPhoto,maxBackup,id,isId,url,item,research,decodeBackup,list,write,merge};
})();
