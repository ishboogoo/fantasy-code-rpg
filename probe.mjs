import { spawn } from 'node:child_process';import http from 'node:http';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const page=fs.readFileSync('page.html');const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end(page);}).listen(4801,'127.0.0.1');
const all={'Chrome':['C:/Program Files/Google/Chrome/Application/chrome.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome'],'Edge':['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/usr/bin/microsoft-edge']};
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));let port=9500;
for(const [name,places] of Object.entries(all)){
  const bin=places.find(p=>fs.existsSync(p));if(!bin){console.log(name,'not here');continue;}
  port++;const c=spawn(bin,['--headless=new','--no-first-run','--no-default-browser-check','--autoplay-policy=no-user-gesture-required','--remote-debugging-port='+port,'--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'p-')),'http://127.0.0.1:4801/'],{stdio:'ignore'});
  try{let t;for(let i=0;i<60&&!t;i++){await wait(500);t=await fetch(`http://127.0.0.1:${port}/json`).then(r=>r.json()).then(l=>l.find(x=>x.type==='page'&&x.url.includes('4801')),()=>null);}
    const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);await wait(3000);
    const a=new Promise(r=>ws.onmessage=m=>r(JSON.parse(m.data)));ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:'new Promise(r=>{var n=0,i=setInterval(()=>{if(window.probe||n++>100){clearInterval(i);r(window.probe?probe():location.href+" never loaded")}},100)})',awaitPromise:true,returnByValue:true,userGesture:true}}));
    const r=await Promise.race([a,wait(30000).then(()=>'timed out')]);console.log('RESULT',os.platform(),name,JSON.stringify(r.result?.result?.value??r));}catch(e){console.log('RESULT',name,'failed',String(e));}
  c.kill();
}
srv.close();process.exit(0);
