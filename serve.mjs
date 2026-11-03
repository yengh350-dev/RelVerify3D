import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const root=resolve(fileURLToPath(new URL('./dist/',import.meta.url)));let port=Number(process.env.RELVERIFY_PORT||4280),attempts=0;
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.glb':'model/gltf-binary','.ply':'application/octet-stream','.splat':'application/octet-stream','.wasm':'application/wasm'};
const server=http.createServer(async(req,res)=>{
 try{const url=new URL(req.url,'http://localhost');const path=resolve(root,'.'+decodeURIComponent(url.pathname));if(path!==root&&!path.startsWith(root+sep)){res.writeHead(403);res.end('Forbidden');return;}let file=path;if((await stat(file)).isDirectory())file=resolve(file,'index.html');const body=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});if(req.method==='HEAD')res.end();else res.end(body);}catch{res.writeHead(404,{'Content-Type':'text/plain;charset=utf-8'});res.end('File not found');}
});
server.listen(port,'127.0.0.1',()=>{const url=`http://127.0.0.1:${port}`;process.stdout.write(`RelVerify3D ready: ${url}\n`);if(process.env.RELVERIFY_OPEN==='1'){const command=process.platform==='darwin'?'open':process.platform==='win32'?'cmd':'xdg-open';const args=process.platform==='win32'?['/c','start','',url]:[url];spawn(command,args,{stdio:'ignore',detached:true}).unref();}});
server.on('error',e=>{if(e.code==='EADDRINUSE'&&attempts++<4){port++;process.stdout.write('Preview port occupied; trying '+port+'\n');server.listen(port,'127.0.0.1');}else{process.stderr.write('Cannot start preview: '+e.message+'\n');process.exitCode=1;}});
