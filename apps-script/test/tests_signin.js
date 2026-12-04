const {load}=require('./harness_auth');let f=0;const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m);if(!c)f++;};
const K='a-long-enough-test-key',W='7.50-16 WGC29';
const sale={nota:'00709',date:'03/12/26',shop:'Test Shop',lines:[{type:W,qty:2,price:2075000}],payment:'',notes:null};
const H=load(),{post,store,clock,sh}=H;
// admin
ok(post({key:'wrong-key-wrong-key',action:'listUsers'}).error==='Wrong key','wrong key refused');
ok(/too short/.test(load({key:'Windpower123'}).post({key:'Windpower123',action:'read'}).error),'short KEY (Windpower123) refused');
ok(post({key:K,action:'addUser',name:'Via',password:'short'}).ok===false,'temporary password under 8 characters refused');
ok(post({key:K,action:'addUser',name:' Via ',password:'temp-pass-1'}).ok,'Kevin adds Via');
ok(!/temp-pass-1/.test(store.USERS),'password not stored in plain text');
// first sign-in
ok(post({action:'signIn',name:'via',password:'nope-nope'}).error==='Wrong name or password','wrong password refused');
ok(post({action:'signIn',name:'Nobody',password:'nope-nope'}).error==='Wrong name or password','unknown name gets the same message');
let r=post({action:'signIn',name:'VIA',password:'temp-pass-1',remember:true});
ok(r.ok&&r.mustChange&&r.name==='Via','sign-in works, name not case sensitive, asks for own password');
const T=r.token;
ok(/Choose your own password/.test(post({token:T,action:'saveSales',sales:[sale]}).error),'cannot save sales before choosing own password');
ok(post({token:T,action:'read'}).mustChange===true,'read says she still has to choose');
ok(/at least 8/.test(post({token:T,action:'setPassword',password:'1234'}).error),'own password under 8 refused');
ok(post({token:T,action:'setPassword',password:'via-own-pass'}).ok,'Via chooses her own password');
r=post({token:T,action:'read'});ok(r.ok&&r.user==='Via'&&!r.mustChange&&r.rows.length>300,'read works, sees all rows');
ok(post({action:'signIn',name:'Via',password:'temp-pass-1'}).ok===false,'temporary password no longer works');
// writing, with a note saying who
const n=sh.getLastRow();r=post({token:T,action:'saveSales',sales:[sale]});
const row=sh.rows.findIndex((x,i)=>i>2&&x&&String(x[1].v)==='00709');
ok(r.ok&&row>0,'Via can save a sale');ok(/Changed in the app by Via/.test(sh.rows[row][1].note||''),'note on the invoice cell says Via changed it');
// not admin
ok(/Only Kevin/.test(post({token:T,action:'addUser',name:'X',password:'xxxxxxxxx'}).error),'Via cannot add people');
ok(/Only Kevin/.test(post({token:T,action:'listUsers'}).error),'Via cannot list people');
// keep me signed in vs not
const S2=post({action:'signIn',name:'Via',password:'via-own-pass',remember:false}).token;
clock.now+=13*36e5;ok(/Signed out/.test(post({token:S2,action:'read'}).error),'not kept: signed out after 12 hours');
ok(post({token:T,action:'read'}).ok,'kept: still in after 12 hours');
clock.now+=20*864e5;ok(post({token:T,action:'read'}).ok,'kept: still in after 20 days (opening the app renews)');
clock.now+=25*864e5;ok(post({token:T,action:'read'}).ok,'kept: still in 45 days later, renewed at day 20');
clock.now+=31*864e5;ok(/Signed out/.test(post({token:T,action:'read'}).error),'kept: signed out after 31 days unused');
// lockout
const T3=post({action:'signIn',name:'Via',password:'via-own-pass',remember:true}).token;
for(let i=0;i<5;i++)post({action:'signIn',name:'via',password:'bad-'+i});
ok(/Too many/.test(post({action:'signIn',name:'Via',password:'via-own-pass'}).error),'5 wrong tries: locked, even with the right password');
clock.now+=16*6e4;ok(post({action:'signIn',name:'Via',password:'via-own-pass'}).ok,'unlocked after 15 minutes');
// list, sign out, reset, remove
r=post({key:K,action:'listUsers'});ok(r.users.length===1&&r.users[0].devices===2,'Kevin sees Via, signed in on 2 devices');
ok(post({token:T3,action:'signOut',token:T3}).ok&&/Signed out/.test(post({token:T3,action:'read'}).error),'sign out ends that session');
const T4=post({action:'signIn',name:'Via',password:'via-own-pass',remember:true}).token;
post({key:K,action:'addUser',name:'Via',password:'new-temp-22'});
ok(/Signed out/.test(post({token:T4,action:'read'}).error),'reset password: her devices are signed out');
ok(post({action:'signIn',name:'Via',password:'new-temp-22'}).mustChange,'reset: new temporary password works and asks to choose');
post({key:K,action:'removeUser',name:'via'});
ok(post({action:'signIn',name:'Via',password:'new-temp-22'}).ok===false,'removed: cannot sign in');
ok(/Signed out/.test(post({token:'',action:'read'}).error)&&/Signed out/.test(post({action:'saveSales',sales:[sale]}).error),'no session, no key: nothing readable or writable');
ok(post({key:K,action:'read'}).ok,'Kevin with the key can still read');
console.log(f?f+' FAILED':'all sign-in checks passed');
