import {alphabet, makePen} from './gan16.mjs?v=path73';

// Each synthetic writer has two sampled family plans for all 180 label profiles.
// The coordinates, timings and residual variation are generated locally.
export function jdh(meta,buffer) {
  const offset=4*meta.size;
  if(meta.architecture!=='GAN73JDH'||meta.alphabet!==alphabet||meta.profiles!==180||
     offset+meta.writers*2*meta.profiles*62!==buffer.byteLength)throw Error('Wrong JDH generator');
  const plans=new Uint8Array(buffer,offset);
  const pen=makePen(meta,buffer.slice(0,offset));
  return (labels,[u,w,z],writer,take,shared)=>{
    const profile=labels.reduce((n,v,i)=>n*[3,4,3,5][i]+v+1,0);
    const start=((writer*2+take)*meta.profiles+profile)*62;
    const noise=z.map((v,i)=>v*Math.sqrt(1-meta.rho[i])+shared[i]*Math.sqrt(meta.rho[i]));
    return pen(labels,[u,w,noise],plans.subarray(start,start+62));
  };
}
