const {load}=require('./harness');let fails=0;
const ok=(c,msg)=>{console.log((c?'  PASS ':'  FAIL ')+msg);if(!c)fails++;};
const row=(sh,r)=>sh.rows[r].slice(0,10).map(x=>x.v);
const findRow=(sh,nota)=>sh.rows.findIndex((r,i)=>i>=3&&r&&String(r[1].v).replace(/^0+/,'')===String(nota).replace(/^0+/,''));
const T=(t,f)=>{console.log(t);f();};
const K='secret',W29='7.50-16 WGC29',S81='7.50-16 WSR81';

T('1. Security',()=>{const {post,get}=load();
  ok(get().ok&&get().app==='windpower-sheet-bridge','opening the link only says it is alive, no data');
  ok(!post({key:'wrong',action:'read'}).ok&&post({key:'wrong',action:'read'}).error==='Wrong key','wrong key is refused');
  ok(!post({action:'read'}).ok,'no key is refused');
  const {post:p2}=load('');ok(/No KEY set/.test(p2({key:'',action:'read'}).error),'script without a KEY refuses everything, even an empty key');});

T('2. Read',()=>{const {post}=load();const r=post({key:K,action:'read'});
  ok(r.ok&&r.rows.length===376,`reads rows 3..378 (got ${r.rows.length})`);ok(r.rows[0][1]==='00387'&&r.rows[375][4]===S81,'first and last rows are right');});

T('3. New sale, one tire',()=>{const {sh,post}=load();
  const r=post({key:K,action:'saveSales',sales:[{nota:'00708',date:'01/12/26',shop:'Acun',lines:[{type:W29,qty:10,price:1950000}],payment:'due 15/12/26',notes:''}]});
  ok(r.ok&&r.saved[0].created&&r.saved[0].row===379,'appended right under the last row (379)');
  ok(JSON.stringify(row(sh,379))===JSON.stringify(['324','00708','01/12/26','Acun',W29,10,1950000,'=F379*G379','due 15/12/26','']),'values: No 324, text invoice and date, formula total');
  ok(sh.rows[379][1].nf==='@'&&sh.rows[379][2].nf==='@','invoice and date stored as text');
  ok(sh.rows[379][1].tpl==='copy-of-377','formatting copied from her last invoice first row (377), not the extra-tire row 378');
  ok(sh.rows[379].every(x=>x.bg===null),'no green or red copied onto the new row');
  ok(row(sh,377)[1]==='00707'&&row(sh,378)[4]===S81,'rows above untouched');});

T('4. New sale, two tire types',()=>{const {sh,post}=load();
  post({key:K,action:'saveSales',sales:[{nota:'00708',date:'01/12/26',shop:'Bp Rudy',lines:[{type:W29,qty:4,price:2175000},{type:S81,qty:2,price:2050000}],payment:'due 31/12/26',notes:''}]});
  ok(JSON.stringify(row(sh,380))===JSON.stringify(['','','','',S81,2,2050000,'=F380*G380','','']),'second tire on its own row, like hers');
  ok(sh.rows[380][4].tpl==='copy-of-378','extra row formatted like her extra-tire row');});

T('5. Payment on her invoice keeps her notes',()=>{const {sh,post}=load();const r0=findRow(sh,'00705');
  post({key:K,action:'saveSales',sales:[{nota:'00705',date:'27/11/26',shop:'JW Ban',lines:[{type:W29,qty:10,price:2075000}],payment:'',notes:'kirim tgl 27/11, tunai 01/12'}]});
  ok(row(sh,r0)[9]==='kirim tgl 27/11, tunai 01/12','notes: hers first, payment added after');
  ok(row(sh,r0)[0]==='321'&&row(sh,r0)[2]==='27/11/26','her No and date unchanged');
  ok(sh.rows[r0][0].bg===grid_bg(r0,0),'her colours on that row kept');
  post({key:K,action:'saveSales',sales:[{nota:'00705',date:'27/11/26',shop:'JW Ban',lines:[{type:W29,qty:10,price:2075000}],payment:'',notes:null}]});
  ok(row(sh,r0)[9]==='kirim tgl 27/11, tunai 01/12','notes left alone when the app has nothing new (null)');});

T('6. Edit: one tire becomes two (rows below move down safely)',()=>{const {sh,post}=load();const r0=findRow(sh,'00703'),below=row(sh,r0+1);
  post({key:K,action:'saveSales',sales:[{nota:'00703',date:'26/11/26',shop:'Anugerah Jaya Ban aju',lines:[{type:W29,qty:50,price:2075000},{type:S81,qty:5,price:2050000}],payment:'due 11/12/26',notes:null}]});
  ok(row(sh,r0+1)[4]===S81&&row(sh,r0+1)[7]===`=F${r0+1}*G${r0+1}`,'new tire row inserted under it, formula points at its own row');
  ok(JSON.stringify(row(sh,r0+2).slice(0,7))===JSON.stringify(below.slice(0,7)),'the next invoice moved down intact');
  ok(row(sh,r0)[9]==='15 hari jambi','her note kept');});

T('7. Edit: two tires become one (extra row removed)',()=>{const {sh,post}=load();const r0=findRow(sh,'00390');
  post({key:K,action:'saveSales',sales:[{nota:'00390',date:'07-10-25',shop:'Bp. Joko',lines:[{type:S81,qty:10,price:1950000}],payment:'due 16-10-25',notes:null}]});
  ok(row(sh,r0+1)[1]==='00391','extra row gone, next invoice (00391) moved up');
  ok(row(sh,r0)[9]==='baru bayar Rp 10.000.000 sisa Rp 21.200.000','her note kept');});

T('8. Void',()=>{const {sh,post}=load();const r0=findRow(sh,'00698'),nxt=row(sh,r0+1)[1];
  post({key:K,action:'saveSales',sales:[{nota:'00698',date:'15/11/26',void:true,notes:''}]});
  ok(row(sh,r0)[3]==='VOID'&&row(sh,r0)[4]===''&&row(sh,r0)[5]==='','written as VOID with no tires, like her 00699');
  ok(row(sh,r0+1)[1]===nxt,'nothing else moved');});

T('9. Delete and renumber',()=>{const {sh,post}=load();const n=sh.getLastRow();
  post({key:K,action:'saveSales',sales:[{nota:'00708',date:'01/12/26',shop:'Acun',lines:[{type:W29,qty:1,price:1}],payment:'',notes:''}]});
  post({key:K,action:'saveSales',sales:[{nota:'00708',remove:true},{nota:'00709',date:'01/12/26',shop:'Acun',lines:[{type:W29,qty:1,price:1}],payment:'',notes:''}]});
  ok(findRow(sh,'00708')<0&&row(sh,379)[1]==='00709','invoice number changed: old rows removed, new one in its place');
  post({key:K,action:'saveSales',sales:[{nota:'00709',remove:true}]});
  ok(sh.getLastRow()===n&&findRow(sh,'00709')<0,'deleted sale removed, sheet back to its size');
  const r=post({key:K,action:'saveSales',sales:[{nota:'99999',remove:true}]});
  ok(r.ok&&r.saved[0].removed===false,'removing a number that is not there changes nothing');});

T('10. Bad input is refused, nothing written',()=>{const {sh,post}=load();const n=sh.getLastRow();
  ok(!post({key:K,action:'saveSales',sales:[{nota:'',lines:[]}]}).ok&&sh.getLastRow()===n,'sale without invoice number refused');
  ok(!post({key:K,action:'dropTable'}).ok,'unknown action refused');});

function grid_bg(r,c){const g=require('./sheet-sample.json');const b=g[r-1][c][1];return b==='none'?null:b;}
console.log(fails?`\n${fails} FAILED`:'\nAll passed');
