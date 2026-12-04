// Same stand-in, plus the services the sign-in code uses: Utilities, CacheService, Session, writable Script properties.
const fs=require('fs'),vm=require('vm'),crypto=require('crypto');
const {makeSheet}=require('./harness_sheet');
function load(opts={}){
  const sh=makeSheet(),store=Object.assign({KEY:opts.key===undefined?'a-long-enough-test-key':opts.key},opts.props||{});
  const cache={},clock={now:Date.now()};
  const RealDate=Date;class FakeDate extends RealDate{constructor(...a){a.length?super(...a):super(clock.now);}static now(){return clock.now;}}
  const ctx={sh,console,JSON,String,Number,Math,Array,Object,Error,Date:FakeDate,module:undefined,
    SpreadsheetApp:{getActive:()=>({getSheetByName:n=>n==='Bookeeping Windpower'?sh:null}),flush(){}},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>k in store?store[k]:null,setProperty(k,v){store[k]=String(v);return this;},deleteProperty(k){delete store[k];}})},
    CacheService:{getScriptCache:()=>({get:k=>cache[k]&&cache[k].exp>clock.now?cache[k].v:null,put(k,v,s){cache[k]={v:String(v),exp:clock.now+s*1000};},remove(k){delete cache[k];}})},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(a,s,c)=>Array.from(crypto.createHash(a).update(String(s),c).digest()).map(b=>b>127?b-256:b),
      getUuid:()=>crypto.randomUUID(),formatDate:(d,tz,f)=>'3 Dec 2026 10:00'},
    Session:{getScriptTimeZone:()=>'Asia/Jakarta'},
    LockService:{getDocumentLock:()=>({waitLock(){},releaseLock(){}})},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:t=>({setMimeType(){return this;},text:t})}};
  vm.createContext(ctx);vm.runInContext(fs.readFileSync(opts.file||require('path').join(__dirname,'..','Code.gs'),'utf8'),ctx);
  const post=b=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(b)}}).text);
  return {sh,ctx,post,store,cache,clock,get:()=>JSON.parse(ctx.doGet({parameter:{}}).text)};
}
module.exports={load};
