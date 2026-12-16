import {connect} from './lib.mjs';
const EMAIL='demo1@example.com', PASS='pass1234';
const URL='http://127.0.0.1:8123/';
async function open(port){
  const p=await connect(port); await p.viewport(); await p.goto(URL);
  await p.waitFor("document.documentElement.getAttribute('data-app-ready')==='1'",20000);
  return p;
}
async function signIn(p){
  await p.eval(`window.MKZCloud.signIn('${EMAIL}','${PASS}'); 'ok'`);
  await p.waitFor("window.MKZCloud.state().signedIn===true",10000);
  const ok=await p.waitFor("window.MKZCloud.state().cloudReady===true",25000);
  await p.sleep(1200);
  return ok;
}
const read=async(p)=>JSON.stringify({
  kpi: await p.eval("document.getElementById('kpiDeadValue').textContent"),
  shop: await p.eval("document.getElementById('name').value"),
  inv2: await p.eval("document.getElementById('inv2name')?.value"),
  state: await p.eval('window.MKZCloud.state()')
});
const A=await open(9222);
console.log('A signin', await signIn(A));
console.log('A after-restore', await read(A));
await A.eval(`(()=>{const set=(id,v)=>{const e=document.getElementById(id); e.value=v; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));};
 set('inv2name','زيت عافية ١ لتر'); set('inv2qty','40'); set('inv2cost','95'); set('inv2sold','1'); set('inv2period','30'); set('inv2move','slow'); return 'set';})()`);
await A.sleep(4000);
console.log('A after-edit', await read(A));
await A.shot('/tmp/mk/t/A-device1.png');
const B=await open(9223);
console.log('B signin', await signIn(B));
console.log('B device2', await read(B));
await B.shot('/tmp/mk/t/B-device2.png');
await A.clearSite('http://127.0.0.1:8123');
await A.goto('about:blank'); await A.sleep(500);
await A.goto(URL);
await A.waitFor("document.documentElement.getAttribute('data-app-ready')==='1'",20000);
console.log('A after-clear (should be empty)', await A.eval("document.getElementById('kpiDeadValue').textContent"));
console.log('A resignin', await signIn(A));
console.log('A after-resignin', await read(A));
await A.shot('/tmp/mk/t/A-afterclear.png');
A.close(); B.close();
