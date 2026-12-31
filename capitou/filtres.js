// Filtres : l'image est dessinée à part, puis reprise d'un coup, comme un filtre de photo. Sans filtre, rien n'est calculé en plus.
import * as T from "./lib/three.module.js";
import {feuille} from './arbres.js';
import {U} from './matieres.js';

export const FILTRES = [
  {k: 'aucun', n: 'Aucun'},
  {k: 'crayon', n: 'Crayon', trait: true},
  {k: 'plan', n: 'Plan bleu', trait: true},
  {k: 'aquarelle', n: 'Aquarelle', trait: true},
  {k: 'blanche', n: 'Maquette', trait: true, blanc: true},
  {k: 'dore', n: 'Doré'},
  {k: 'miniature', n: 'Miniature'},
  {k: 'noir', n: 'Noir et blanc'},
  {k: 'ancien', n: 'Ancien'},
];

// Maquette blanche : la teinte de chaque matière est ramenée au blanc avant l'éclairage, les creux et les vitres restent gris.
// Le signal passe par le brouillard, seul réglage que toutes les matières partagent : début négatif = blanc.
T.ShaderChunk.lights_physical_fragment =
  `#ifdef USE_FOG
if(fogNear<0.){float bl=dot(diffuseColor.rgb,vec3(.3,.55,.15));diffuseColor.rgb=vec3(.80,.79,.765)*(.50+.50*smoothstep(.0,.17,bl));}
#endif
` + T.ShaderChunk.lights_physical_fragment;

const TON = `
vec3 ton(vec3 color){color*=uE;float bas=min(color.r,min(color.g,color.b));color-=bas<.05?bas*(.36-3.6*bas):.009;float p=max(color.r,max(color.g,color.b));if(p>=.74){float d=.26,n=1.-d*d/(p+d-.74);color*=n/p;float g=1.-1./(.15*(p-n)+1.);color=mix(color,vec3(n),g);}
 color=clamp(color,0.,1.);return mix(1.055*pow(color,vec3(1./2.4))-.055,color*12.92,vec3(lessThanEqual(color,vec3(.0031308))));}
float lu(vec3 c){return dot(c,vec3(.3,.59,.11));}
float h2(vec2 p){p=mod(p,1013.);return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float papier(vec2 p){return vn(p*.9)*.5+vn(p*.37+7.)*.3+vn(p*.11+3.)*.2;}
vec3 img(vec2 u){return ton(texture2D(tC,u).rgb);}
vec3 clair(vec3 c){return mix(c,pow(c,vec3(.58)),uNu);}      // la nuit, un dessin s'éclaircit
`;
// 1/profondeur varie en ligne droite sur un plan. Ses pentes, de part et d'autre d'un pixel, donnent donc les deux faces qui s'y
// touchent : il y a une arête quand elles n'ont pas la même orientation. Un sol en pente douce n'en a pas, une corniche si.
const ARETE = `
float iz(vec2 u){float d=texture2D(tD,u).r;return (uF-(uF-uN)*d)/(uN*uF);}
vec3 face(float gx,float gy,float c,vec2 r){return normalize(vec3(gx,gy,c-gx*r.x-gy*r.y));}
float arete(vec2 u,float r){u=(floor(u/uT)+.5)*uT;r=max(1.,floor(r+.5));vec2 a=vec2(uT.x*r,0.),b=vec2(0.,uT.y*r);float c=iz(u),k=1./(r*uA),x1=iz(u+a),x0=iz(u-a),y1=iz(u+b),y0=iz(u-b);vec2 ra=(u-.5)/uT*uA;
 vec3 n1=face((x1-c)*k,(y1-c)*k,c,ra),n2=face((c-x0)*k,(c-y0)*k,c,ra),n3=face((x1-c)*k,(c-y0)*k,c,ra),n4=face((c-x0)*k,(y1-c)*k,c,ra);
 return smoothstep(.03,.16,1.-min(dot(n1,n2),dot(n3,n4)))*smoothstep(.0022,.0055,max(c,max(max(x0,x1),max(y0,y1))));}
float contour(vec2 u,float r){vec2 a=vec2(uT.x*r,0.),b=vec2(0.,uT.y*r);float x=lu(img(u+a))-lu(img(u-a)),y=lu(img(u+b))-lu(img(u-b));return sqrt(x*x+y*y);}
bool ciel(vec2 u){return texture2D(tD,u).r>=.9999999;}
// le trait s'allège au loin, et dans le feuillage
float leger(vec2 u){float z=1./iz(u),f=min(texture2D(tC,u).a,min(texture2D(tC,u+uT*1.5).a,texture2D(tC,u-uT*1.5).a));return mix(1.,.62,smoothstep(35.,170.,z))*mix(.34,1.,smoothstep(.55,.95,f));}
`;
const CORPS = {
  aucun: 'return img(u);', // pour sa vignette seulement
  crayon: `
 vec2 w=(vec2(vn(p*.045),vn(p*.045+31.))-.5)*1.7*uR*uT,q=u+w;float g=papier(p);vec3 c=clair(img(q));float l=lu(c);bool s=ciel(q);
 vec3 pap=vec3(.968,.955,.925)*(.955+.07*g);
 float tr=max(arete(q,uR)*.95,s?0.:smoothstep(.06,.26,contour(q,uR*.8))*.75);tr=max(tr,arete(q+vec2(2.1,-1.3)*uR*uT,uR)*.32)*(s?1.:leger(q));
 float t=s?1.-.10*u.y:l;vec2 k=p+vec2(vn(p*.03),vn(p*.03+11.))*4.;
 float a=abs(fract((k.x+k.y)/6.4)-.5)*2.,b=abs(fract((k.x-k.y*.8)/6.)-.5)*2.,e=abs(fract((k.x*.25+k.y)/5.)-.5)*2.;
 float ha=smoothstep(.0,.6,(.74-t)*1.5-a*.55)*.42+smoothstep(.0,.6,(.46-t)*2.-b*.55)*.5+smoothstep(.0,.6,(.24-t)*3.-e*.5)*.5;ha*=.5+.8*g;
 vec3 lavis=mix(pap,pap*clamp(c*1.12+.10,0.,1.),s?.55:.66);
 vec3 o=mix(lavis,mix(vec3(.20,.19,.22),c*.55,.4),clamp(ha,0.,.8)*(s?.3:1.));return mix(o,vec3(.17,.165,.185),clamp(tr*(.58+.6*g),0.,.92));`,
  plan: `
 float g=papier(p);bool s=ciel(u);float l=lu(img(u));vec3 f=mix(vec3(.085,.235,.45),vec3(.125,.30,.54),g*.55+.22*(1.-u.y));
 if(!s)f=mix(f,vec3(.30,.50,.74),l*l*.42);
 vec2 m=abs(fract(p/26.)-.5)*26.;f=mix(f,vec3(.45,.62,.82),(1.-smoothstep(.0,.9,min(13.-m.x,13.-m.y)))*.0+ (smoothstep(12.4,13.,max(m.x,m.y)))*(s?.20:.06));
 float a=arete(u,uR),b=smoothstep(.09,.34,contour(u,uR*.7));
 return mix(f,vec3(.95,.975,1.),clamp(max(a*.96,b*.55)*(.80+.3*g)*(s?1.:leger(u)),0.,1.));`,
  aquarelle: `
 vec2 w=(vec2(vn(p*.028),vn(p*.028+17.))-.5)*5.*uR*uT;vec2 q=u+w;float g=papier(p*1.2);
 vec3 m[4];vec3 s2[4];for(int i=0;i<4;i++){m[i]=vec3(0);s2[i]=vec3(0);}float pas=uR*uK;
 for(int j=0;j<=RAY;j++)for(int i=0;i<=RAY;i++){vec2 d=vec2(float(i),float(j))*pas*uT;vec3 c;c=img(q+vec2(-d.x,-d.y));m[0]+=c;s2[0]+=c*c;c=img(q+vec2(d.x,-d.y));m[1]+=c;s2[1]+=c*c;c=img(q+vec2(-d.x,d.y));m[2]+=c;s2[2]+=c*c;c=img(q+d);m[3]+=c;s2[3]+=c*c;}
 float n=float((RAY+1)*(RAY+1));vec3 o=vec3(0);float tot=0.;for(int i=0;i<4;i++){m[i]/=n;vec3 v=abs(s2[i]/n-m[i]*m[i]);float k=1./pow(1.+900.*(v.r+v.g+v.b),3.);o+=m[i]*k;tot+=k;}o/=tot;
 o=clair(o);float l=lu(o);o=mix(vec3(l),o,1.28);vec3 pap=vec3(.985,.975,.95);
 float lav=vn(p*.012)*.55+vn(p*.034+9.)*.45;o=1.-(1.-o)*(.72+.42*lav);                 // lavis inégal
 float e=smoothstep(.05,.26,contour(q,uR*2.2));o*=1.-.30*e;                                 // le pigment s'accumule au bord
 float a=arete(q,uR);o=mix(o,o*.45+vec3(.05,.05,.08),a*.40*(.5+g));                     // trait de plume léger
 o=mix(o,pap,.10+.16*smoothstep(.45,.95,g));
 vec2 b=min(u,1.-u)/uT/uR;float bo=min(b.x,b.y)+(vn(p*.02)-.5)*34.+(vn(p*.11)-.5)*9.;o=mix(pap,o,smoothstep(3.,13.,bo));return o*pap;`,
  blanche: `
 vec3 fond=mix(vec3(.835,.85,.87),vec3(.945,.95,.955),smoothstep(1.,.35,u.y));if(ciel(u))return fond;
 vec2 q=(floor(u/uT)+.5)*uT;vec3 c=img(u);float k=iz(q),z=1./k,ao=0.,al=fract(52.98*fract(dot(floor(u/uT),vec2(.0671,.00584))))*6.283,ry=clamp(.6/(z*uA),2.5*uR,38.*uR);
 for(int i=0;i<16;i++){float t=(float(i)+.5)/16.,an=al+float(i)*2.4;vec2 d=floor(vec2(cos(an),sin(an))*sqrt(t)*ry+.5)*uT;float a=iz(q+d),b=iz(q-d);ao+=clamp((a+b-2.*k)*z*z*4.-.02-z*z*4e-7/uN,0.,1.)*smoothstep(.75,.25,abs(1./a-z))*smoothstep(.75,.25,abs(1./b-z));}
 c=vec3(lu(c))*vec3(1.,.992,.975);c=pow(c,vec3(.86));float fe=leger(u);c*=1.-.5*fe*clamp(ao/16.*1.6,0.,1.);c=mix(c,fond,smoothstep(160.,900.,z));
 return mix(c,vec3(.34,.35,.38),max(arete(u,uR)*.42,smoothstep(.05,.2,contour(u,uR*.7))*.22)*fe);`,
  dore: `
 vec3 c=img(u);float l=lu(c);c=mix(c,c*c*(3.-2.*c),.35);c*=mix(vec3(.99,.95,1.01),vec3(1.08,1.01,.86),smoothstep(.1,.85,l));
 vec3 h=vec3(0);for(int i=0;i<10;i++){float a=float(i)*2.4,r=sqrt(float(i)+.5)*6.5*uR;h+=max(img(u+vec2(cos(a),sin(a))*r*uT)-.55,0.);}c+=h/10.*vec3(.62,.44,.22);
 c=mix(c,vec3(lu(c)),-.10);vec2 v=u-.5;return clamp(c*(1.-.75*dot(v,v)),0.,1.);`,
  miniature: `
 float d=u.y-uY,r=smoothstep(.055,.42,abs(d))*13.*uR;vec3 c=img(u);float n=1.;if(r>.6)for(int i=0;i<26;i++){float a=float(i)*2.39996,q=sqrt((float(i)+.5)/26.)*r;c+=img(u+vec2(cos(a),sin(a))*q*uT);n+=1.;}c/=n;
 c=mix(vec3(lu(c)),c,1.42);c=mix(c,c*c*(3.-2.*c),.42);return clamp(c*1.05,0.,1.);`,
  noir: `
 vec3 c=img(u);float l=dot(c,vec3(.62,.33,.05));l=mix(l,l*l*(3.-2.*l),.75);vec2 v=u-.5;l*=1.-.85*dot(v,v);l+=(h2(floor(p*1.4)+uG)-.5)*.055;return vec3(l)*vec3(1.,.995,.98);`,
  ancien: `
 vec3 c=img(u);float l=lu(c);vec3 a=mix(vec3(.20,.13,.09),vec3(.99,.92,.76),smoothstep(.02,1.,l*.96+.05));c=mix(c,a,.80);c=c*.90+.055;
 vec2 v=u-.5;float ro=dot(v,v);c*=1.-1.0*ro;c+=(papier(p*.8)-.5)*.05+(h2(floor(p*1.3)+uG)-.5)*.045;return c;`,
};
const ENTETE = `uniform sampler2D tC,tD;uniform vec2 uT;uniform float uE,uN,uF,uA,uR,uK,uY,uG,uNu;varying vec2 u0;` + TON;

export function filtreur(R, S, cam, leger) {
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)),
    plate = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    F = new T.Scene(),
    M = {};
  quad.frustumCulled = false;
  F.add(quad);
  const cible = trait => {
    // les filtres dessinés lisent les profondeurs, les autres lissent les bords
    const r = new T.WebGLRenderTarget(4, 4, {type: moitie ? T.HalfFloatType : T.UnsignedByteType, samples: trait ? 0 : 4, depthBuffer: true});
    if (trait) r.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
    return r;
  };
  const C = {},
    moitie = R.extensions.has('EXT_color_buffer_float') || R.extensions.has('EXT_color_buffer_half_float');
  const vide = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  vide.needsUpdate = true;
  const matiere = k =>
    (M[k] ??= new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: Object.fromEntries(['tC', 'tD', 'uT', 'uE', 'uN', 'uF', 'uA', 'uR', 'uK', 'uY', 'uG', 'uNu'].map(n => [n, {value: n == 'uT' ? new T.Vector2() : 1}])),
      defines: {RAY: leger ? 3 : 4},
      vertexShader: 'varying vec2 u0;void main(){u0=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: ENTETE + ARETE + `vec3 effet(vec2 u,vec2 p){${CORPS[k]}}\nvoid main(){gl_FragColor=vec4(effet(u0,u0/uT/uR),1.);}`,
    }));
  /** dessine la scène avec le filtre i, à l'écran ou dans une cible ; w, h : taille en pixels, r : pixels par point d'écran */
  function rendre(i, w, h, r, vers = null) {
    const f = FILTRES[i],
      c = (C[(f.trait ? 'trait' : 'photo') + (vers ? '_v' : '')] ??= cible(f.trait));
    if (c.width != w || c.height != h) c.setSize(w, h);
    const fn = S.fog.near,
      ff = S.fog.far;
    if (f.blanc) {
      S.fog.near = -1;
      S.fog.far = 1e6;
    }
    feuille.value = f.trait ? 0.5 : 1;
    R.setRenderTarget(c);
    R.render(S, cam);
    feuille.value = 1;
    S.fog.near = fn;
    S.fog.far = ff;
    const m = matiere(f.k),
      u = m.uniforms;
    u.tC.value = c.texture;
    u.tD.value = c.depthTexture || vide;
    u.uT.value.set(1 / w, 1 / h);
    u.uE.value = R.toneMappingExposure;
    u.uN.value = cam.near;
    u.uF.value = cam.far;
    u.uA.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / h;
    u.uR.value = r;
    u.uK.value = leger ? 1.5 : 1.25;
    u.uNu.value = U.nuit.value;
    u.uY.value = 0.46;
    u.uG.value = (u.uG.value * 1.7 + 13.1) % 97;
    quad.material = m;
    R.setRenderTarget(vers);
    R.render(F, plate);
    R.setRenderTarget(null);
  }
  /** petites images de la vue courante, une par filtre, dessinées dans les toiles données */
  function vignettes(toiles, n = 132) {
    const v = new T.WebGLRenderTarget(n, n, {samples: 0}),
      px = new Uint8Array(n * n * 4),
      asp = cam.aspect;
    cam.aspect = 1;
    cam.updateProjectionMatrix();
    toiles.forEach((t, i) => {
      rendre(i, n, n, 0.42, v);
      R.readRenderTargetPixels(v, 0, 0, n, n, px);
      t.width = t.height = n;
      const x = t.getContext('2d'),
        im = x.createImageData(n, n);
      for (let y = 0; y < n; y++) im.data.set(px.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4);
      for (let k = 3; k < im.data.length; k += 4) im.data[k] = 255;
      x.putImageData(im, 0, 0);
    });
    cam.aspect = asp;
    cam.updateProjectionMatrix();
    v.dispose();
  }
  return {rendre, vignettes};
}
