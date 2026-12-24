// The opening picture: the Earth at dusk, drawn with points, where each modelled city sends out radio waves.
export function makeGlobe({THREE,U,sky,PR,small,places}){
const R=300,scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(40,1,2,9000),earth=new THREE.Group();cam.up.set(0,0,1);scene.add(earth);
const back=new THREE.Mesh(sky.geometry,sky.material);back.renderOrder=-3;scene.add(back);
// Sheikh Zayed Grand Mosque in fine lines, on the sky behind the Earth (the Earth covers it)
const MQ={map:{value:null},rect:{value:new THREE.Vector4()},op:{value:0}};
new THREE.TextureLoader().load('img/mosque.webp',t=>{MQ.map.value=t});
const mosque=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:MQ,transparent:true,depthWrite:false,
 vertexShader:'uniform vec4 rect;varying vec2 u;void main(){u=uv;gl_Position=vec4(rect.xy+(position.xy*.5+.5)*rect.zw,.9999,1.);}',
 fragmentShader:'uniform sampler2D map;uniform float op,day;varying vec2 u;void main(){float a=texture2D(map,u).a*op;if(a<.004)discard;gl_FragColor=vec4(mix(vec3(.83,.89,1.),vec3(.30,.42,.60),day),a);}'}));
mosque.frustumCulled=false;mosque.renderOrder=-3;scene.add(mosque);
const rad=Math.PI/180,at=(lat,lon)=>new THREE.Vector3(Math.cos(lat*rad)*Math.cos(lon*rad),Math.cos(lat*rad)*Math.sin(lon*rad),Math.sin(lat*rad));
const B=places.map(p=>at(p.lat,p.lon)),V={T:{value:0},px:{value:PR*(small?1.2:1)},uB:{value:B},uP:{value:new THREE.Vector3(0,0,1)},uQ:{value:0},sun:{value:new THREE.Vector3(.62,.3,.6).normalize()},day:{value:0},uS:U.uS,uSky:U.uSky,fadeOut:{value:1}};MQ.day=V.day;
const RAMP=`uniform vec3 uS[5],uSky[3],sun;uniform float day;
vec3 ramp(float t){vec3 c=mix(uS[0],uS[1],smoothstep(0.,.28,t));c=mix(c,uS[2],smoothstep(.28,.52,t));c=mix(c,uS[3],smoothstep(.52,.76,t));return mix(c,uS[4],smoothstep(.76,1.,t));}`;
const ocean=new THREE.Mesh(new THREE.SphereGeometry(R*.996,128,96),new THREE.ShaderMaterial({uniforms:V,
 vertexShader:'varying vec3 n,w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;n=normalize(w);gl_Position=projectionMatrix*viewMatrix*p;}',
 fragmentShader:`varying vec3 n,w;${RAMP}void main(){vec3 v=normalize(cameraPosition-w);float f=pow(1.-max(dot(n,v),0.),3.),l=smoothstep(-.25,.95,dot(n,sun));
 vec3 nc=mix(vec3(.035,.05,.125),vec3(.16,.13,.33),l)+mix(vec3(.2,.16,.42),vec3(1.,.5,.4),l)*f*(.25+.9*l);
 vec3 dc=mix(vec3(.60,.74,.88),vec3(.84,.91,.96),l)+vec3(.12)*f;
 gl_FragColor=vec4(mix(nc,dc,day),1.);}`}));ocean.renderOrder=-1;scene.add(ocean);
const air=new THREE.Mesh(new THREE.SphereGeometry(R*1.3,96,64),new THREE.ShaderMaterial({uniforms:V,transparent:true,depthWrite:false,side:THREE.BackSide,
 vertexShader:'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
 fragmentShader:`varying vec3 w;${RAMP}void main(){vec3 d=normalize(w-cameraPosition),q=cameraPosition-d*dot(cameraPosition,d);float r=length(q),g=clamp(1.-(r-${R}.)/${R*.2}.,0.,1.),l=smoothstep(-.35,.9,dot(normalize(q),sun));
 vec3 c=mix(mix(vec3(.36,.30,.72),vec3(1.,.58,.42),l),vec3(1.),day*.8);gl_FragColor=vec4(c,(pow(g,3.2)*.85+pow(g,14.)*.5)*(.22+.95*l)*step(${R-2}.,r));}`}));air.renderOrder=-2;scene.add(air);
let pts=null;const mat=new THREE.ShaderMaterial({uniforms:V,transparent:true,depthWrite:false,
 vertexShader:`attribute float a;uniform float T,px,uQ;uniform vec3 uB[${B.length}],uP;varying vec3 c;varying float al;${RAMP}
 void main(){vec3 n=position;float w=0.,g=0.;
  for(int i=0;i<${B.length};i++){float d=acos(clamp(dot(n,uB[i]),-1.,1.));if(i<3)for(int k=0;k<2;k++){float t=fract(T*.085+float(i)*.31+float(k)*.5),r=t*1.15;w+=exp(-pow((d-r)/(.008+.02*t),2.))*pow(1.-t,1.4);}g+=exp(-d*26.);}
  float m=acos(clamp(dot(n,uP),-1.,1.)),q=(.5+.5*sin(m*95.-T*7.))*exp(-m*13.)*uQ;
  vec3 wn=normalize(mat3(modelMatrix)*n);float l=smoothstep(-.3,.85,dot(wn,sun)),e=clamp(w*1.1+g*.7+q*.95,0.,1.);
  vec3 base=mix(mix(vec3(.50,.50,.80),vec3(1.,.66,.5),l)*(.82+.4*a),mix(vec3(.20,.27,.42),vec3(.33,.38,.5),l),day);
  c=mix(base,ramp(.5+.5*e),smoothstep(.04,.55,e));
  vec4 p=modelViewMatrix*vec4(n*${R}.*(1.+.014*w+.012*q),1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(px*(1.+e*.9)*${small?900:1000}./-p.z,1.*px,9.*px);
  vec3 vd=normalize(-p.xyz),vn=normalize(normalMatrix*n);al=smoothstep(0.,.28,dot(vn,vd))*(.72+.28*e);}`,
 fragmentShader:'varying vec3 c;varying float al;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;gl_FragColor=vec4(c,al*smoothstep(.5,.32,r));}'});
const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);const d=x.getImageData(0,0,c.width,c.height).data,n=small?170000:340000,P=[],A=[],ga=Math.PI*(3-Math.sqrt(5));
 for(let i=0;i<n;i++){const z=1-2*(i+.5)/n,r=Math.sqrt(1-z*z),l=(ga*i)%(2*Math.PI),X=r*Math.cos(l),Y=r*Math.sin(l),u=Math.min(c.width-1,(Math.atan2(Y,X)/(2*Math.PI)+.5)*c.width|0),v=Math.min(c.height-1,(.5-Math.asin(z)/Math.PI)*c.height|0);if(d[(v*c.width+u)*4]>127){P.push(X,Y,z);A.push(Math.random())}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('a',new THREE.Float32BufferAttribute(A,1));pts=new THREE.Points(g,mat);pts.frustumCulled=false;earth.add(pts)};im.src='img/land.png';
const SUN=V.sun.value.clone(),X=new THREE.Vector3(1,0,0);let s=0,vLon=14,vLat=small?27:27,sx=0,sy=0,held=false,still0=0,mx=-9,my=0,live=0;const ray=new THREE.Raycaster(),nd=new THREE.Vector2(),ball=new THREE.Sphere(new THREE.Vector3(),R),hit=new THREE.Vector3(),q=new THREE.Vector3(),mix=(a,b,t)=>a+(b-a)*t;
return{scene,cam,
 pointer(x,y){mx=x*2-1;my=1-y*2;live=1},// turn by hand, in degrees; it keeps a little momentum and stays where it is left
 drag(x,y){held=true;vLon-=x;vLat+=y;sx=-x;sy=y;still0=0},drop(){held=false},
 look(d){V.day.value=d?1:0},
 // screen place of city i, or null when it is behind the Earth
 pin(i,w,h){q.copy(B[i]).multiplyScalar(R).applyMatrix4(earth.matrixWorld);const front=q.clone().normalize().dot(cam.position.clone().sub(q).normalize())>.12;q.project(cam);return front?[(q.x+1)/2*w,(1-q.y)/2*h]:null},
 frame(dt,now,target,w,h,phone,still,page){s=still?target:mix(s,target,1-Math.exp(-dt*7));if(!still)V.T.value=now/1000;
  if(!held){vLon+=sx*dt*60;vLat+=sy*dt*60;const f=Math.exp(-dt*3.5);sx*=f;sy*=f}else{still0+=dt;if(still0>.08)sx=sy=0}
  vLat=Math.max(-65,Math.min(70,vLat));
  const z=Math.max(0,Math.min(1,s/.62)),e=z*z*(3-2*z),idle=still||page?0:Math.sin(now/14000)*2.5,vl=page?24:vLon+idle,lon=vl+(((2.3-vl)%360+540)%360-180)*e,lat=mix(page?24:vLat,48.9,e)*rad,D=mix(phone?980:page?820:690,R+26,Math.pow(e,.8));
  earth.rotation.z=-Math.PI/2-lon*rad;earth.updateMatrixWorld();
  cam.position.set(0,-D*Math.cos(lat),D*Math.sin(lat));cam.lookAt(0,0,0);cam.aspect=w/h;
  cam.setViewOffset(w,h,phone?0:-w*.215*(1-e),-h*(phone&&!page?.31:page?.16:.3)*(1-e),w,h);cam.updateProjectionMatrix();cam.updateMatrixWorld();back.position.copy(cam.position);
  {const r=-(lat-27*rad)*(1-e);back.rotation.x=r;V.sun.value.copy(SUN).applyAxisAngle(X,r)}   // the dusk stays behind the Earth however it is turned
  {const mw=phone?w*1.15:Math.min(w*.64,1100),mh=mw*474/1010,x0=phone?-w*.07:0;MQ.rect.value.set(x0/w*2-1,-1,mw/w*2,mh/h*2);MQ.op.value=MQ.map.value&&!page?(1-e)*.1:0}
  if(mx>-5){nd.set(mx,my);ray.setFromCamera(nd,cam);const on=ray.ray.intersectSphere(ball,hit);if(on){earth.worldToLocal(hit).normalize();V.uP.value.lerp(hit,Math.min(1,dt*10)).normalize()}V.uQ.value=mix(V.uQ.value,on&&live&&!still?1:0,Math.min(1,dt*4))}}}}
