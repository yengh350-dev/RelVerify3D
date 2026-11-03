from pathlib import Path
import concurrent.futures as cf, subprocess, xml.etree.ElementTree as ET, json, hashlib, heapq, time
import numpy as np
ROOT=Path(__file__).resolve().parents[1]; RAW=ROOT/'training/raw'; RAW.mkdir(exist_ok=True)
COMMIT='bf5a226f6088ec96bf0d2dbee3253a8ea6119b83'; ids=list(range(0,300,5)); rng=np.random.default_rng(20261007)
def download(i):
 p=RAW/f'world_{i}.world'
 if not p.exists(): subprocess.run(['curl','-sSL','--fail','--retry','2','--max-time','30',f'https://raw.githubusercontent.com/Daffan/the-barn-challenge/{COMMIT}/jackal_helper/worlds/BARN/world_{i}.world','-o',str(p)],check=True)
 return i,p
with cf.ThreadPoolExecutor(max_workers=8) as ex: files=list(ex.map(download,ids))
print('Downloaded',len(files),'maps',flush=True)
def grid_of(p):
 r=ET.parse(p).getroot(); c=[]
 for m in r.findall('world/model'):
  cy=m.find('link/collision/geometry/cylinder')
  if cy is not None:
   pose=list(map(float,m.find('pose').text.split())); c.append([pose[0]+4.5,pose[1],float(cy.find('radius').text)])
 g=np.zeros((64,30),dtype=np.uint8)
 for x,z,rad in c:
  j=int(round((x-.075)/.15)); k=int(round((z-.075)/.15))
  if 0<=j<30 and 0<=k<64:g[k,j]=1
 return g,c
def inflated(g):
 out=g.copy(); out[0,:]=out[-1,:]=1;out[:,0]=out[:,-1]=1
 # One-cell Chebyshev inflation: conservative circular robot envelope on .15m cells.
 for dy in [-1,0,1]:
  for dx in [-1,0,1]:
   a=np.roll(np.roll(g,dy,axis=0),dx,axis=1);out=np.maximum(out,a)
 return out
DIR=[(-1,0,1),(1,0,1),(0,-1,1),(0,1,1),(-1,-1,2**.5),(1,-1,2**.5),(-1,1,2**.5),(1,1,2**.5)]
def distances(g,s):
 h,w=g.shape; d=np.full(g.shape,np.inf);d[s[1],s[0]]=0;q=[(0,s[0],s[1])]
 while q:
  v,x,y=heapq.heappop(q)
  if v>d[y,x]:continue
  for dx,dy,c in DIR:
   a,b=x+dx,y+dy
   if a<0 or a>=w or b<0 or b>=h or g[b,a] or (dx and dy and (g[y,a] or g[b,x])):continue
   n=v+c*.15
   if n<d[b,a]:d[b,a]=n;heapq.heappush(q,(n,a,b))
 return d
# Match browser features exactly. Input coordinates are integer cell indices.
def features(g,s,t):
 h,w=g.shape;x,z=s;a,b=t;length=np.hypot(a-x,b-z); count=max(2,int(length*2)+1);hits=0
 for v in np.linspace(0,1,count):hits+=g[int(np.floor(z+(b-z)*v+.5)),int(np.floor(x+(a-x)*v+.5))]
 rect=g[min(z,b):max(z,b)+1,min(x,a):max(x,a)+1]
 local=lambda x,y:float(g[max(0,y-3):min(h,y+4),max(0,x-3):min(w,x+4)].mean())
 return [x/w,z/h,a/w,b/h,abs(a-x)/w,abs(b-z)/h,length/np.hypot(w,h),float(g.mean()),hits/count,float(rect.mean()),local(x,z),local(a,b)]
maps=[];samples=[];manifest=[]
for n,(i,p) in enumerate(files):
 g,c=grid_of(p); safe=inflated(g);free=np.argwhere(safe==0)
 m={'id':i,'width':30,'height':64,'resolution':.15,'cells':g.ravel().tolist(),'source':'BARN Gazebo cylinder geometry; projected occupancy','cylinders':c};maps.append(m)
 manifest.append({'map':i,'path':str(p.relative_to(ROOT)),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size})
 if len(free)<20:continue
 for _ in range(20):
  y,x=free[rng.integers(len(free))];s=(int(x),int(y)); d=distances(safe,s)
  cand=np.argwhere(np.isfinite(d)&(d>1.0))
  if len(cand)<6:continue
  for j in rng.choice(len(cand),6,replace=False):
   b,a=map(int,cand[j]);t=(a,b);eu=float(np.hypot(a-x,b-y)*.15)
   samples.append({'map':i,'s':list(s),'t':list(t),'x':features(g,s,t),'distance':float(d[b,a]),'euclidean':eu})
 if n%10==0:print('Labels',n,len(samples),flush=True)
shuffled=rng.permutation(ids).tolist(); splits={'train':shuffled[:40],'validation':shuffled[40:50],'test':shuffled[50:]}
for m in maps:
 t=[v for v in samples if v['map']==m['id']]
 if t:m['demoTask']={'s':t[0]['s'],'targets':[v['t'] for v in t if v['s']==t[0]['s']][:3]}
(ROOT/'dist/data/barn-maps.json').write_text(json.dumps({'commit':COMMIT,'maps':maps,'splits':splits},separators=(',',':')))
(ROOT/'training/samples.json').write_text(json.dumps(samples,separators=(',',':')))
(ROOT/'training/source-manifest.json').write_text(json.dumps({'repo':'https://github.com/Daffan/the-barn-challenge','commit':COMMIT,'maps':manifest,'license':'MIT repository LICENSE; included','derivation':'Parse SDF world cylinder centers, project to 30x64 .15m cells. No official BARN score claimed.'},indent=2))
X=np.array([s['x'] for s in samples]); E=np.array([s['euclidean'] for s in samples]);D=np.array([s['distance'] for s in samples]);Y=np.log(D/E)[:,None]
masks={k:np.array([s['map'] in v for s in samples]) for k,v in splits.items()};tr=masks['train'];va=masks['validation'];te=masks['test']
mu=X[tr].mean(0); sd=X[tr].std(0)+1e-6;X=(X-mu)/sd
W1=rng.normal(0,.15,(12,32));b1=np.zeros((1,32));W2=rng.normal(0,.15,(32,16));b2=np.zeros((1,16));W3=rng.normal(0,.1,(16,1));b3=np.zeros((1,1));params=[W1,b1,W2,b2,W3,b3];M=[np.zeros_like(v) for v in params];V=[np.zeros_like(v) for v in params]
def forward(x):
 a=np.tanh(x@params[0]+params[1]);b=np.tanh(a@params[2]+params[3]);y=b@params[4]+params[5];return a,b,y
def metric(mask):
 pred=E[mask]*np.exp(np.clip(forward(X[mask])[2].ravel(),0,2));return float(np.mean(abs(pred-D[mask])))
best=float('inf');bestp=None;curves=[];t0=time.time()
for epoch in range(1,401):
 a,b,y=forward(X[tr]);dy=2*(y-Y[tr])/tr.sum();g3=b.T@dy;gb3=dy.sum(0,keepdims=True);db=(dy@params[4].T)*(1-b*b);g2=a.T@db;gb2=db.sum(0,keepdims=True);da=(db@params[2].T)*(1-a*a);g1=X[tr].T@da;gb1=da.sum(0,keepdims=True)
 for j,g in enumerate([g1,gb1,g2,gb2,g3,gb3]):
  M[j]=.9*M[j]+.1*g;V[j]=.999*V[j]+.001*g*g;params[j]-=.003*(M[j]/(1-.9**epoch))/(np.sqrt(V[j]/(1-.999**epoch))+1e-8)
 v=metric(va)
 if v<best:best=v;bestp=[p.copy() for p in params];bestep=epoch
 if epoch==1 or epoch%10==0:curves.append({'epoch':epoch,'trainMAE':metric(tr),'validationMAE':v})
params=bestp
report={'dataset':'BARN projected synthetic navigation maps','date':'2026-10-07','seed':20261007,'architecture':[12,32,16,1],'epochs':400,'selectedEpoch':bestep,'label':'8-neighbor Dijkstra distance on conservatively inflated occupancy; no corner cutting','task':'predict navigation distance, not collision avoidance or robot success','features':['sx/w','sz/h','gx/w','gz/h','abs(dx)/w','abs(dz)/h','euclidean/map diagonal','global occupancy','line occupancy','bounding-box occupancy','start local occupancy','goal local occupancy'],'splits':splits,'counts':{k:int(m.sum()) for k,m in masks.items()},'curves':curves,'metrics':{k:{'modelMAE_m':metric(m),'euclideanMAE_m':float(np.mean(abs(E[m]-D[m])))} for k,m in masks.items()},'trainingSeconds':time.time()-t0,'scope':'Held-out map identities, same synthetic BARN distribution. No trained perception, hardware control, aerodynamic or contact physics.'}
# Paired bootstrap on MAP aggregates, not pretending individual routes are independent scenes.
a,b,pred=forward(X);pred=E*np.exp(np.clip(pred.ravel(),0,2)); errors=[]
for i in splits['test']:
 m=np.array([s['map']==i for s in samples]);errors.append(float(np.mean(abs(E[m]-D[m])-abs(pred[m]-D[m]))))
bt=np.mean(rng.choice(errors,(2000,len(errors)),replace=True),axis=1);report['testMapPairedImprovementCI_m']=np.quantile(bt,[.025,.975]).tolist();report['testMapPairedImprovement_m']=float(np.mean(errors))
model={'schema':'relverify3d.cost-model.v1','mean':mu.tolist(),'std':sd.tolist(),'weights':[p.tolist() for p in params],'architecture':[12,32,16,1],'selectedEpoch':bestep,'scope':'BARN .15m projected maps with one-cell inflation; advisory route ranking only'}
(ROOT/'dist/data/cost-model.json').write_text(json.dumps(model,separators=(',',':')));(ROOT/'dist/data/training-report.json').write_text(json.dumps(report,indent=2));(ROOT/'reports/training-report.json').write_text(json.dumps(report,indent=2))
print(json.dumps({k:report[k] for k in ['counts','metrics','trainingSeconds','selectedEpoch','testMapPairedImprovementCI_m']},indent=2),flush=True)
