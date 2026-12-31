// Three sine/cosine pairs for x and y at segment midpoints, weighted by ink length.
export function pathFeatures(strokes) {
  const points = strokes.flat();
  const xs = points.map(p=>p[0]), ys = points.map(p=>p[1]);
  const left=Math.min(...xs), top=Math.min(...ys);
  const cx=(left+Math.max(...xs))/2, cy=(top+Math.max(...ys))/2;
  const span=2*Math.max(cx-left,cy-top);
  const steps=[];
  let total=0;
  for(const stroke of strokes){
    for(let j=1;j<stroke.length;j++){
      const [a,b,t]=stroke[j-1], [x,y,s]=stroke[j];
      const d=Math.hypot(x-a,y-b);
      if(s<=t || !d)continue;
      steps.push([d,((a+x)/2-cx)/span,((b+y)/2-cy)/span]);
      total+=d;
    }
  }
  if(!total)return null;
  let arc=0;
  const out=new Float64Array(12);
  for(const [length,x,y] of steps){
    const w=length/total,u=arc+w/2;
    for(let j=0;j<3;j++){
      const angle=2*Math.PI*(j+1)*u, a=w*Math.sin(angle),b=w*Math.cos(angle);
      out[4*j]+=a*x;
      out[4*j+1]+=a*y;
      out[4*j+2]+=b*x;
      out[4*j+3]+=b*y;
    }
    arc+=w;
  }
  return Float32Array.from(out);
}

export function pathScores(state,paths){
  if(paths.some(p=>!p.path))return null;
  const {mu,scale,weight,offset}=state;
  const out=offset.slice();
  for(let i=0;i<mu.length;i++){
    const x=paths[Math.floor(i/12)].path[i%12];
    const v=Math.min(4,Math.max(-4,(x-mu[i])/scale[i]));
    for(let j=0;j<5;j++)out[j]+=v*weight[i*5+j];
  }
  return out;
}
