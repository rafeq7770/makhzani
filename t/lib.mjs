export async function connect(port){
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find(t=>t.type==='page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ ws.onopen=res; ws.onerror=rej; });
  let id=0; const pending=new Map();
  ws.onmessage = (m)=>{ const d=JSON.parse(m.data); if(d.id&&pending.has(d.id)){ const {res}=pending.get(d.id); pending.delete(d.id); res(d); } };
  function send(method,params={}){ const i=++id; return new Promise(res=>{ pending.set(i,{res}); ws.send(JSON.stringify({id:i,method,params})); }); }
  const api = {
    send, close:()=>ws.close(),
    async eval(expression){ const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true}); if(r.result&&r.result.exceptionDetails) return {error:r.result.exceptionDetails.text||JSON.stringify(r.result.exceptionDetails)}; return r.result&&r.result.result?r.result.result.value:null; },
    async goto(url){ await send('Page.navigate',{url}); },
    async viewport(w=390,h=844){ await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:2,mobile:true}); },
    async shot(path){ const r=await send('Page.captureScreenshot',{format:'png'}); const fs=await import('fs'); fs.writeFileSync(path, Buffer.from(r.result.data,'base64')); return path; },
    async clearSite(origin){ await send('Storage.clearDataForOrigin',{origin,storageTypes:'all'}); await send('Network.clearBrowserCache'); },
    async waitFor(expr, timeout=15000){ const t0=Date.now(); while(Date.now()-t0<timeout){ const v=await api.eval(expr); if(v) return v; await new Promise(r=>setTimeout(r,300)); } return null; },
    sleep:(ms)=>new Promise(r=>setTimeout(r,ms))
  };
  await send('Page.enable'); await send('Runtime.enable');
  return api;
}
