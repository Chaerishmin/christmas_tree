// The only values sent to GitHub are a public web client ID and the Apps Script /exec URL.
'use strict';
const WinterNet=(()=>{
  const conf=window.TREE_CONFIG||{};
  const url=/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(conf.apiUrl)?conf.apiUrl:'';
  const clientId=/^[0-9]+-[\w-]+\.apps\.googleusercontent\.com$/.test(conf.googleClientId)?conf.googleClientId:'';
  const service='chaemin-friends-tree-v1';
  class TreeError extends Error{constructor(code,message){super(message);this.code=code;}}
  async function call(op,args={},jwt=null){
    if(!url)throw new TreeError('CONFIG','운영자가 웹 앱 주소를 연결하면 편지를 볼 수 있어.');
    const u=new URL(url),post=jwt!==null;
    const options={method:post?'POST':'GET',mode:'cors',credentials:'omit',redirect:'follow',referrerPolicy:'no-referrer',cache:'no-store'};
    if(post){
      options.headers={'Content-Type':'text/plain;charset=UTF-8'};
      options.body=JSON.stringify({...args,op,credential:jwt});
    }else{
      u.searchParams.set('op',op);
      for(const [k,v] of Object.entries(args))u.searchParams.set(k,v);
    }
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),45000);
    try{
      const response=await fetch(u,{...options,signal:ctl.signal});
      if(!response.ok)throw Error();
      const envelope=await response.json();
      if(envelope.ok===false&&envelope.error)throw new TreeError(envelope.error.code,envelope.error.message);
      if(envelope.ok!==true||!envelope.data)throw Error();
      if((op==='tree'||op==='ping')&&envelope.data.service!==service)throw new TreeError('CONFIG','친구용 웹 앱 주소를 확인해줘.');
      return envelope.data;
    }catch(e){
      if(e instanceof TreeError)throw e;
      throw new TreeError('NETWORK','서버 응답을 확인하지 못했어. 연결을 확인하고 다시 시도해줘.');
    }finally{clearTimeout(timer);}
  }
  return Object.freeze({call,clientId,url,TreeError});
})();
// 공유 눈 v1 시작 · 기존 LP 및 트리 코드 뒤에 추가
;(() => {
  'use strict';
  if (typeof document === 'undefined') return;
  function start(){
    const room = document.getElementById('room');
    const can = document.getElementById('snowCan');
    const peel = document.getElementById('peel');
    if (!room || !can || !peel || !WinterNet.url || room.dataset.frostReady) return;
    room.dataset.frostReady = '1';
    const SERVICE = 'chaemin-room-snow/1', LIFE = 10800000, BATCH = 20;
    const SPRAY = 'chaemin.winter.friends.snow.v1.', PRINT = 'chaemin.winter.stencil.';
    const started = Date.now();
    const visit = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
    const local = new Set(), remote = new Set(), sending = new Map(), drawing = new Map();
    const notice = document.createElement('p');
    notice.id = 'snowStatus';notice.setAttribute('role','status');notice.hidden = true;
    notice.style.cssText = 'margin:6px auto;color:#ffe7bd;font:13px/1.55 sans-serif;text-align:center;word-break:keep-all';
    const bar = document.querySelector('.postbar');
    if (bar) bar.after(notice); else room.after(notice);
    const status = {read:'',write:'',storage:''};
    function say(key,text){
      status[key] = text;
      notice.textContent = status.storage || status.write || status.read;
      notice.hidden = !notice.textContent;
    }
    const guide = document.querySelector('#snowGuide span');
    if(guide) guide.textContent = '물건 위에 꾹! 눈은 3시간 동안 공개돼.';
    const choices = document.getElementById('patternChoices');
    if(choices){
      const hint = document.createElement('p');
      hint.className = 'hint';hint.textContent = '떼어낸 눈 무늬는 3시간 동안 모두에게 보여.';
      choices.before(hint);
    }
    const keyOf = id => (id[0]==='s'?SPRAY:PRINT)+id.slice(1);
    function idOf(key){
      if(typeof key!=='string')return '';
      if(key.startsWith(SPRAY))return 's'+key.slice(SPRAY.length);
      if(key.startsWith(PRINT))return 't'+key.slice(PRINT.length);
      return '';
    }
    function clean(id,v){
      if(!v||!Number.isSafeInteger(v.at))return null;
      if(/^s(?:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|[a-z0-9]{8,12}-[a-z0-9]{1,18})$/.test(id)){
        const {seed,points}=v;
        if(Number.isInteger(seed)&&seed>=0&&seed<40&&Array.isArray(points)&&points.length>0&&
           points.length<=120&&points.every(n=>Number.isInteger(n)&&n>=0&&n<3*768*512))return {id,seed,points};
      }else if(/^t[a-z0-9]{8,30}$/.test(id)){
        const {pattern,x,y,bits}=v;
        if(['star','flake','paw'].includes(pattern)&&Number.isInteger(x)&&Number.isInteger(y)&&
            x>=38&&x<=730&&y>=40&&y<=372&&typeof bits==='string'&&bits.length===864&&
            /^[A-Za-z0-9+/]{864}$/.test(bits)&&!/^A+$/.test(bits))return {id,pattern,x,y,bits};
      }
      return null;
    }

    // Reuse the existing terrain, stacking, stencil masks and local melt timers.
    // Server data is drawn in memory only. It is never put into localStorage.
    let frame=0;
    function drain(){
      frame=0;
      if(document.hidden)return;
      const until=performance.now()+7;
      for(const [id,value] of drawing){
        drawing.delete(id);
        if(!local.has(id)){
          const raw=value && value.at+LIFE>Date.now()?JSON.stringify(value):null;
          window.dispatchEvent(new StorageEvent('storage',{key:keyOf(id),newValue:raw}));
        }
        if(performance.now()>=until)break;
      }
      if(drawing.size)frame=requestAnimationFrame(drain);
    }
    function scheduleDraw(){
      if(!document.hidden&&!frame&&drawing.size)frame=requestAnimationFrame(drain);
    }
    let revision='',reading=false;
    async function sync(){
      if(reading||document.hidden)return;
      reading=true;
      try{
        const data=await WinterNet.call('snow',revision?{v:revision}:{});
        if(data?.service!==SERVICE||typeof data.version!=='string'||!Number.isSafeInteger(data.now))throw Error();
        if(!data.same){
          if(!Array.isArray(data.items)||data.items.length>900)throw Error();
          const snapshot=new Map(),now=Date.now();
          for(const item of data.items){
            if(!item||typeof item.id!=='string')continue;
            const v=clean(item.id,item),age=data.now-item.at;
            if(!v||age<0||age>=LIFE)continue;
            const {id,...shape}=v;
            snapshot.set(id,shape.points?{...shape,at:now-age,settled:true,terrainVersion:8}:{...shape,at:now-age});
          }
          for(const id of remote)if(!snapshot.has(id)){
            remote.delete(id);
            if(!local.has(id))drawing.set(id,null);
          }
          for(const [id,obj] of snapshot){
            if(!local.has(id)&&!remote.has(id))drawing.set(id,obj);
            if(!local.has(id))remote.add(id);
            sending.delete(id);
          }
          scheduleDraw();
        }
        revision=data.version;
        say('read','');
        if(!sending.size)say('write','');
      }catch(err){
        say('read',err?.code==='INPUT'?'공유 눈 연결 전이야. Apps Script 배포 버전을 확인해 줘.':'친구들 눈을 불러오지 못했어. 잠시 후 다시 확인할게.');
      }finally{reading=false}
    }

    let posting=false,timer=0,retry=0,nextPost=0;
    function queue(delay=900){
      if(posting||timer||!sending.size||document.hidden)return;
      timer=setTimeout(()=>{timer=0;send(false)},Math.max(delay,nextPost-Date.now()));
    }
    async function send(leaving){
      if(posting||!sending.size)return;
      if(!leaving&&Date.now()<nextPost){queue();return}
      const now=Date.now(),batch=[];
      for(const [id,{item,at}] of sending){
        const age=Math.max(0,now-at);
        if(age>=LIFE){sending.delete(id);continue}
        batch.push({...item,age});if(batch.length>=BATCH)break;
      }
      if(!batch.length){say('write','');return}
      posting=true;
      const controller=new AbortController();
      const guard=setTimeout(()=>controller.abort(),35000);
      try{
        const url=new URL(WinterNet.url);
        url.searchParams.set('op','snow');
        const res=await fetch(url,{
          method:'POST',body:JSON.stringify({visit,batch}),headers:{'Content-Type':'text/plain;charset=UTF-8'},
          credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'follow',
          keepalive:true,signal:controller.signal
        });
        if(!res.ok)throw Error();
        const reply=await res.json();
        if(reply.ok!==true||reply.data?.service!==SERVICE||!Array.isArray(reply.data.accepted)||
           !batch.every(b=>reply.data.accepted.includes(b.id)))throw new Error(reply?.error?.code||'SNOW');
        for(const b of batch)sending.delete(b.id);
        retry=0;nextPost=now+1800;
        say('write','');
      }catch(err){
        const limited=err.message==='SNOW_LIMIT';
        retry=limited?65000:Math.min(60000,Math.max(3000,2*retry));
        nextPost=Date.now()+retry;
        say('write',limited?'눈이 많이 쌓였어. 잠시 후 공유를 다시 시도할게.':'아직 내 화면에만 보여. 눈 공유를 다시 시도할게.');
      }finally{
        clearTimeout(guard);posting=false;queue(250);
      }
    }

    // Only new records made during a spray or peel gesture may leave this page.
    let holding=false,sprayUntil=0,printUntil=0,scanTimer=0;
    function scan(initial=false){
      const now=Date.now();
      try{
        const store=window.localStorage;
        for(let i=0,n=store.length;i<n;i++){
          const key=store.key(i),id=idOf(key);
          if(!id||local.has(id))continue;
          local.add(id);
          if(initial||remote.has(id))continue;
          if(id[0]==='s'?(!holding&&now>sprayUntil):now>printUntil)continue;
          let obj;try{obj=JSON.parse(store.getItem(key))}catch{continue}
          if(!obj||obj.at<started||obj.at>now+2000||now-obj.at>=LIFE)continue;
          if(id[0]==='s'&&(!obj.settled||obj.terrainVersion!==8))continue;
          const item=clean(id,obj);
          if(item)sending.set(id,{item,at:obj.at});
        }
        say('storage','');
      }catch{
        say('storage','브라우저 저장소가 꺼져 있어. 직접 뿌린 눈은 이 화면에만 보여.');
      }
      if(!initial)queue();
    }
    function watch(){
      if(scanTimer)return;
      scanTimer=setTimeout(()=>{
        scanTimer=0;scan();
        if(holding||Date.now()<Math.max(sprayUntil,printUntil))watch();
      },480);
    }
    function begin(){
      if(can.getAttribute('aria-pressed')!=='true')return;
      holding=true;sprayUntil=Date.now()+4200;watch();
    }
    function finish(){
      if(!holding)return;
      holding=false;sprayUntil=Date.now()+4200;watch();
    }
    room.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0)begin()},true);
    for(const n of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(n,finish,true);
    room.addEventListener('keydown',e=>{if(e.code==='Space'&&e.target===room)begin()},true);
    document.addEventListener('keyup',e=>{if(e.code==='Space')finish()},true);
    window.addEventListener('blur',finish);
    peel.addEventListener('click',()=>{if(!peel.disabled){printUntil=Date.now()+1600;watch()}},true);
    // Cross-tab writes are already displayed by the room. Only their originating tab should post.
    window.addEventListener('storage',e=>{
      if(!e.isTrusted)return;
      const id=idOf(e.key);
      if(id&&e.newValue!==null)local.add(id);
    });
    function leave(){
      finish();scan();clearTimeout(timer);timer=0;
      if(sending.size&&!posting&&(!retry||Date.now()>=nextPost))send(true);
    }
    window.addEventListener('pagehide',leave);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)leave();
      else{scan();queue(0);scheduleDraw();sync()}
    });
    window.addEventListener('pageshow',e=>{if(e.persisted){sync();scheduleDraw();queue(0)}});
    document.getElementById('refreshTree')?.addEventListener('click',sync);
    scan(true);
    sync();
    setInterval(sync,30000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
// 공유 눈 v1 끝
