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
