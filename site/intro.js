// Moving picture behind the page titles: one cloud of points that takes the shape of a scanned city,
// its materials, its signal, a real spectrogram or a ring. `s` selects the shape.
export function makeIntro({THREE,U,sky,PR,small}){
const NX=small?240:384,NY=small?150:240,N=NX*NY,scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(40,1,2,9000);cam.up.set(0,0,1);
const backdrop=new THREE.Mesh(sky.geometry,sky.material);backdrop.renderOrder=-2;scene.add(backdrop);
const f=n=>new Float32Array(N*n),pos=f(3),aC=f(3),aCol=f(3),aMat=f(3),aL=f(1),aS=f(3),aR=f(2);
for(let j=0,i=0;j<NY;j++)for(let k=0;k<NX;k++,i++){const u=k/(NX-1)-.5,v=j/(NY-1)-.5;pos[i*3]=u*1500;pos[i*3+1]=v*900+120;aS[i*3]=u*640;aS[i*3+1]=v*400;aR[i*2]=Math.random();aR[i*2+1]=Math.random();aC.set([pos[i*3],pos[i*3+1],0],i*3);aCol.set([.6,.65,.8],i*3);aMat.set([.6,.65,.8],i*3)}
const g=new THREE.BufferGeometry(),A=(n,a,s)=>g.setAttribute(n,new THREE.BufferAttribute(a,s));A('position',pos,3);A('aC',aC,3);A('aCol',aCol,3);A('aMat',aMat,3);A('aL',aL,1);A('aS',aS,3);A('aR',aR,2);
const V={s:{value:0},T:{value:0},mo:{value:new THREE.Vector2(9e3,9e3)},px:{value:PR*(small?1.45:1)},dark:{value:1},uS:U.uS};
const mat=new THREE.ShaderMaterial({uniforms:V,transparent:true,depthWrite:false,
vertexShader:`attribute vec3 aC,aCol,aMat,aS;attribute float aL;attribute vec2 aR;uniform float s,T,px,dark;uniform vec2 mo;uniform vec3 uS[5];varying vec3 c;varying float al;
vec3 ramp(float t){vec3 c=mix(uS[0],uS[1],smoothstep(0.,.28,t));c=mix(c,uS[2],smoothstep(.28,.52,t));c=mix(c,uS[3],smoothstep(.52,.76,t));return mix(c,uS[4],smoothstep(.76,1.,t));}
float k(float e){return smoothstep(0.,1.,clamp((s-e)*1.7-aR.x*.7,0.,1.));}
vec3 burst(float w,float a){float n=sin(w*3.14159);return n*a*vec3(sin(aR.y*40.+T),cos(aR.x*40.),.6+aR.y);}
void main(){float w1=k(0.),w2=k(1.),w3=k(2.),w4=k(3.),w5=k(4.);
 vec2 q=position.xy;float d1=distance(q,vec2(-260.,260.)),d2=distance(q,vec2(330.,150.)),dm=distance(q,mo);
 float h=sin(d1*.045-T*2.1)*13.*exp(-d1/620.)+sin(d2*.06-T*2.7)*11.*exp(-d2/520.)+sin(dm*.085-T*5.)*24.*exp(-dm/120.);
 vec3 p=vec3(q,h);c=ramp(clamp(.42+h/34.,.16,1.));
 p=mix(p,aC,w1)+burst(w1,46.);c=mix(c,aCol,w1);
 c=mix(c,aMat,w2);
 vec3 sig=aL<-.5?aCol*.5:ramp(.12+aL*.95)*1.15;c=mix(c,sig,w3);
 vec3 sp=vec3(aS.xy,aS.z*120.);p=mix(p,sp,w4)+burst(w4,70.);c=mix(c,ramp(.08+aS.z*.95),w4);
 float a=aR.x*6.28318+T*(.1+.05*aR.y),m=52.*sqrt(aR.y)*(1.+.35*sin(a*3.+T*.6)),b=aR.y*97.+T*.5;
 vec3 lp=vec3((225.+m*cos(b))*cos(a),(225.+m*cos(b))*sin(a),m*sin(b)+26.*sin(a*2.+T*.4));
 p=mix(p,lp,w5)+burst(w5,60.);c=mix(c,ramp(.3+.7*pow(.5+.5*sin(a*2.-T*1.3),2.)),w5);
 vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(px*1150./-v.z*(1.+.7*w3*(1.-w4)*step(-.5,aL)),1.2*px,5.*px);al=smoothstep(1500.,500.,-v.z)*mix(.92,.8,dark);}`,
fragmentShader:`varying vec3 c;varying float al;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;gl_FragColor=vec4(c,al*smoothstep(.5,.28,r));}`});
const pts=new THREE.Points(g,mat);pts.frustumCulled=false;scene.add(pts);
const CAM=[[0,-540,170,0,90,0],[300,-400,250,-30,0,10],[150,-430,290,-50,0,0],[280,-420,400,10,0,0],[0,-420,360,0,-10,40],[0,-520,380,0,0,0]];
const side=[-1,-1,1,-1,1,-1];   // where the words sit: the picture moves the other way
const hit=new THREE.Vector3(),ray=new THREE.Raycaster(),pl=new THREE.Plane(new THREE.Vector3(0,0,1),0),nd=new THREE.Vector2();let mx=0,my=0,s=0,lines=null;
return{scene,cam,V,
 // scanned city: points along the building edges and over the surfaces, and a street grid that carries the computed signal
 city(P,col,mc,ed,level){const R=345,tri=P.length/9,cs=new Float64Array(tri),ne=ed.length/6,ce=new Float64Array(ne);let S=0,L=0;
  for(let i=0;i<tri;i++){const o=i*9,x=P[o+3]-P[o],y=P[o+4]-P[o+1],z=P[o+5]-P[o+2],a=P[o+6]-P[o],b=P[o+7]-P[o+1],c=P[o+8]-P[o+2];S+=Math.hypot(y*c-z*b,z*a-x*c,x*b-y*a)*(Math.hypot(P[o],P[o+1])<R?1:0);cs[i]=S}
  for(let i=0;i<ne;i++){const o=i*6;L+=Math.hypot(ed[o+3]-ed[o],ed[o+4]-ed[o+1],ed[o+5]-ed[o+2])*(Math.hypot(ed[o],ed[o+1])<R?1:0);ce[i]=L}
  const pick=(c,r)=>{let a=0,b=c.length-1;while(a<b){const m=a+b>>1;c[m]<r?a=m+1:b=m}return a},street=[];
  for(let y=-R;y<R;y+=small?5:3.6)for(let x=-R;x<R;x+=small?5:3.6)if(x*x+y*y<R*R){const l=level(x,y);if(l>-1.5)street.push([x,y,Math.max(0,l)])}
  for(let i=street.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[street[i],street[j]]=[street[j],street[i]]}
  const ns=Math.min(street.length,N*.36|0),vivid=v=>{const m=(v[0]+v[1]+v[2])/3;return v.map(x=>Math.max(0,Math.min(1,m+(x-m)*1.9)))};
  const idx=Uint32Array.from({length:N},(_,i)=>i);for(let i=N-1;i>0;i--){const j=Math.random()*(i+1)|0,q=idx[i];idx[i]=idx[j];idx[j]=q}
  for(let q=0;q<N;q++){const i=idx[q]*3;if(q<ns){const[x,y,l]=street[q];aC.set([x,y,.3],i);aCol.set([.27,.33,.5],i);aMat.set([.78,.3,.2],i);aL[i/3]=l;continue}
   let o;if(q%10<7){const e=pick(ce,Math.random()*L),u=Math.random();o=e*6;for(let k=0;k<3;k++)aC[i+k]=ed[o+k]+u*(ed[o+3+k]-ed[o+k]);aCol.set([.86,.9,1],i);const roof=aC[i+2]>8;aMat.set(roof?[.35,.66,1]:[1,.8,.4],i)}
   else{o=pick(cs,Math.random()*S)*9;let u=Math.random(),v=Math.random();if(u+v>1){u=1-u;v=1-v}for(let k=0;k<3;k++)aC[i+k]=P[o+k]+u*(P[o+3+k]-P[o+k])+v*(P[o+6+k]-P[o+k]);aCol.set([.42,.46,.6],i);aMat.set(vivid([0,1,2].map(k=>Math.pow(mc[o+k],.4545))).map(x=>x*.75),i)}
   aL[i/3]=-1}
  for(const k of['aC','aCol','aMat','aL'])g.attributes[k].needsUpdate=true},
 spectrogram(img){const c=document.createElement('canvas');c.width=NX;c.height=NY;const x=c.getContext('2d');x.drawImage(img,0,0,NX,NY);const d=x.getImageData(0,0,NX,NY).data;
  for(let i=0;i<N;i++){const j=(NY-1-Math.floor(i/NX))*NX+i%NX,r=d[j*4],gg=d[j*4+1],b=d[j*4+2],M=Math.max(r,gg,b),m=Math.min(r,gg,b),D=M-m||1;let h=M==r?(gg-b)/D:M==gg?2+(b-r)/D:4+(r-gg)/D;h=Math.max(0,Math.min(4,h));aS[i*3+2]=1-h/4}g.attributes.aS.needsUpdate=true},
 addLines(l){lines=l;scene.add(l)},
 pointer(x,y){mx=x*2-1;my=1-y*2},
 look(day){V.dark.value=day?0:1;mat.blending=day?THREE.NormalBlending:THREE.AdditiveBlending;mat.needsUpdate=true},
 frame(dt,now,target,w,h,phone,still,page){s=still?Math.round(target):s+(target-s)*(1-Math.exp(-dt*(page?2.2:5)));V.s.value=s;if(!still)V.T.value=now/1000;
  const i=Math.min(4,Math.floor(s)),t=s-i,e=t*t*(3-2*t),a=CAM[i],b=CAM[i+1],L=k=>a[k]+(b[k]-a[k])*e,o=still?0:Math.sin(now/9000)*.16+mx*.07,c=Math.cos(o),q=Math.sin(o),tx=L(3),ty=L(4),z=phone?1.5:1,dx=(L(0)-tx)*z,dy=(L(1)-ty)*z;
  cam.position.set(tx+dx*c-dy*q,ty+dx*q+dy*c,L(2)*z-my*14);cam.lookAt(tx,ty,L(5));cam.aspect=w/h;const sd=page?-1:side[i]+(side[i+1]-side[i])*e,hero=page?0:Math.max(0,1-s);
  cam.setViewOffset(w,h,phone?0:sd*w*.17*(1-hero),page?h*.1:phone?h*.17*(1-hero)-h*.14*hero:-h*.1*hero,w,h);cam.updateProjectionMatrix();backdrop.position.copy(cam.position);
  if(s<1){nd.set(mx,my);ray.setFromCamera(nd,cam);if(ray.ray.intersectPlane(pl,hit))V.mo.value.lerp(nd.set(hit.x,hit.y),Math.min(1,dt*9))}
  if(lines){const v=Math.max(0,1-Math.abs(s-3)*1.6);lines.visible=v>.01;lines.material.opacity=v}}}}
