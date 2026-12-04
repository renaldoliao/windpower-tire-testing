// A small stand-in for Google Sheets / Apps Script, loaded with Via's real rows, to run Code.gs unchanged.
const fs=require('fs'),vm=require('vm');
const grid=JSON.parse(fs.readFileSync(require('path').join(__dirname,'sheet-sample.json')));
function makeSheet(){
  const rows=[null];               // 1-indexed rows of 11 cells
  grid.forEach((r,i)=>{rows.push(r.slice(0,11).map((c,j)=>({v:c[0],bg:c[1]==='none'?null:c[1],nf:null,tpl:'orig'+(i+1)})));});
  while(rows.length<1004)rows.push(Array.from({length:11},()=>({v:'',bg:null,nf:null,tpl:'blank'})));
  const blank=()=>Array.from({length:11},()=>({v:'',bg:null,nf:null,tpl:'inserted'}));
  const disp=(r,c)=>{const x=rows[r][c-1];if(typeof x.v==='string'&&x.v.startsWith('=')){const f=+String(rows[r][5].v).replace(/\D/g,''),g=+String(rows[r][6].v).replace(/\D/g,'');return 'Rp'+(f*g).toLocaleString('en-US');}
    if(typeof x.v==='number'&&c===7)return 'Rp'+x.v.toLocaleString('en-US');return String(x.v);};
  const sh={log:[],rows,
    getLastRow(){for(let r=rows.length-1;r>=1;r--)if(rows[r].some(x=>String(x.v)!==''))return r;return 0;},
    getMaxRows(){return rows.length-1;},
    insertRowsAfter(after,n){rows.splice(after+1,0,...Array.from({length:n},blank));sh.log.push(`insert ${n} after ${after}`);
      rows.forEach((r,i)=>{if(r)r.forEach(x=>{if(typeof x.v==='string'&&x.v.startsWith('='))x.v=x.v.replace(/([A-Z])(\d+)/g,(m,a,b)=>a+(+b>after?+b+n:+b));});});},
    deleteRows(start,n){rows.splice(start,n);sh.log.push(`delete ${n} at ${start}`);
      rows.forEach(r=>{if(r)r.forEach(x=>{if(typeof x.v==='string'&&x.v.startsWith('='))x.v=x.v.replace(/([A-Z])(\d+)/g,(m,a,b)=>a+(+b>=start+n?+b-n:+b));});});},
    getRange(r,c,nr=1,nc=1){const cells=()=>{const o=[];for(let i=0;i<nr;i++){o.push([]);for(let j=0;j<nc;j++)o[i].push(rows[r+i][c-1+j]);}return o;};
      return{
        getDisplayValues(){const o=[];for(let i=0;i<nr;i++){o.push([]);for(let j=0;j<nc;j++)o[i].push(disp(r+i,c+j));}return o;},
        getDisplayValue(){return disp(r,c);},
        setValue(x){rows[r][c-1].v=x;return this;},
        setNote(t){rows[r][c-1].note=t;return this;},
        clearContent(){cells().flat().forEach(x=>{x.v='';});return this;},
        setValues(v){if(v.length!==nr||v[0].length!==nc)throw new Error(`setValues size ${v.length}x${v[0].length} into ${nr}x${nc}`);v.forEach((row,i)=>row.forEach((x,j)=>{rows[r+i][c-1+j].v=x;}));},
        setNumberFormat(f){cells().flat().forEach(x=>x.nf=f);},
        setBackground(b){cells().flat().forEach(x=>x.bg=b);},
        breakApart(){sh.log.push(`breakApart ${r}+${nr}`);return this;},
        copyFormatToRange(s2,c1,c2,r1,r2){for(let rr=r1;rr<=r2;rr++)for(let cc=c1;cc<=c2;cc++){const src=rows[r][cc-1];Object.assign(rows[rr][cc-1],{bg:src.bg,nf:src.nf,tpl:'copy-of-'+r});}}
      };}
  };return sh;
}
function load(key='secret'){
  const sh=makeSheet();
  const ctx={sh,console,JSON,String,Number,Math,Array,module:undefined,
    SpreadsheetApp:{getActive:()=>({getSheetByName:n=>n==='Bookeeping Windpower'?sh:null}),flush(){}},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='KEY'?key:null})},
    LockService:{getDocumentLock:()=>({waitLock(){},releaseLock(){}})},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:t=>({setMimeType(){return this;},text:t})}};
  vm.createContext(ctx);vm.runInContext(fs.readFileSync(require('path').join(__dirname,'..','Code.gs'),'utf8'),ctx);
  const post=b=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(b)}}).text);
  return {sh,ctx,post,get:()=>JSON.parse(ctx.doGet({parameter:{}}).text)};
}
module.exports={load,makeSheet};
