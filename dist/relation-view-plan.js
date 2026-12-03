// Enumerate the subsets of the 12 named cameras. For equally informative,
// equally short sets, prefer well-exposed objects and broader exploration before
// minimizing open Euclidean travel. This matters when objects have moved.
export function planEvidenceViews(ranking,budget,origin) {
  const n=ranking.length;
  if(!n || budget<=0)return null;
  const visibilityMasks=new Map();
  ranking.forEach((row,i)=>row.expectedIds.forEach(id=>visibilityMasks.set(id,(visibilityMasks.get(id)||0)|(1<<i))));
  if(!visibilityMasks.size)return null;
  const masks=[...visibilityMasks.values()], size=1<<n, counts=new Uint8Array(size);
  let bestCount=0, bestSize=n+1, choices=[];
  for(let mask=1;mask<size;mask++){
    const count=counts[mask]=1+counts[mask&(mask-1)];
    if(count>budget || (bestCount===masks.length && count>bestSize))continue;
    let covered=0;for(const views of masks)if(views&mask)covered++;
    if(covered<bestCount || (covered===bestCount && count>bestSize))continue;
    if(covered>bestCount || count<bestSize){bestCount=covered;bestSize=count;choices=[];}
    choices.push(mask);
  }
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const positions=ranking.map(row=>row.view.pos),memo=new Map();
  function shortest(mask,from){
    if(!mask)return {cost:0,first:-1};
    const key=mask*(n+1)+from;
    if(memo.has(key))return memo.get(key);
    let best={cost:Infinity,first:-1};
    for(let j=0;j<n;j++)if(mask&(1<<j)){
      const cost=distance(from===n?origin:positions[from],positions[j])+shortest(mask^(1<<j),j).cost;
      if(cost<best.cost-1e-10)best={cost,first:j};
    }
    memo.set(key,best);return best;
  }
  let best=null;
  for(const mask of choices){
    // For equal nominal coverage, a weak silhouette at the visibility gate
    // is less robust to pose errors. Keep the first action exploratory even
    // when the old map suggests several views would all see the same IDs.
    for(let j=0;j<n;j++)if(mask&(1<<j)){
      const routeCost=distance(origin,positions[j])+shortest(mask^(1<<j),j).cost;
      const robustness=3*(ranking[j].expectedGain||0)+.06*(ranking[j].newCells||0);
      const utility=robustness-.025*routeCost;
      if(!best || utility>best.utility+1e-10)best={first:j,cost:routeCost,mask,utility};
    }
  }
  const viewIds=[];
  let mask=best.mask^(1<<best.first),from=best.first;viewIds.push(ranking[from].view.id);
  while(mask){const j=shortest(mask,from).first;viewIds.push(ranking[j].view.id);mask^=1<<j;from=j;}
  return {viewIds,expectedCoverage:bestCount,travel:best.cost};
}
