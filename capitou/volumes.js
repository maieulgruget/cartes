// Façades en volume. Chaque ouverture est un simple rectangle posé sur le mur : le shader y creuse l'embrasure et dessine
// la menuiserie au fond. Volets, appuis, balcons, stores et descentes d'eau sont de vraies boîtes, qui portent ombre.
// Le modèle vient de donnees/facades.json : une liste d'éléments par mur, relevés sur photo ou inventés par règles.
import * as T from "./lib/three.module.js";
import {U, BRUIT, BOITE} from './matieres.js';

const TYPE = {n: 1, o: 1, f: 2, r: 3, p: 4, q: 5, G: 6, A: 7, W: 8, g: 9, O: 10, H: 11};
const MAILLE = 45; // les éléments sont regroupés par carrés de 45 m : la carte graphique ignore ceux qui sont hors champ
const lin = h => {
  const c = new T.Color('#' + h);
  return [c.r, c.g, c.b];
};

// ---- dessin des menuiseries (coordonnées en mètres dans l'ouverture)
const DESSIN = `
float bande(float x,float c,float d,float f){return clamp(.5-(abs(x-c)-d)/f,0.,1.);}
vec3 volet(vec2 p,float w,float h,vec3 c,float st,vec2 f){
 float cadre=max(max(bande(p.x,0.,.055,f.x),bande(p.x,w,.055,f.x)),max(bande(p.y,0.,.07,f.y),bande(p.y,h,.06,f.y)));
 if(st<1.5){float t=max(cadre,h>1.1?bande(p.y,h*.46,.045,f.y):0.);float s=fract(p.y/.048);float a=1.-smoothstep(.012,.04,f.y);
  float l=mix(.80,.58+.52*s,a);return c*mix(l,1.02,t);}
 float s=fract(p.x/.105);float a=1.-smoothstep(.01,.05,f.x);float j=mix(1.,1.-.42*smoothstep(.40,.48,abs(s-.5)),a);
 float b=max(bande(p.y,h*.16,.05,f.y),bande(p.y,h*.84,.05,f.y));float bb=max(bande(p.y,h*.16-.055,.008,f.y),bande(p.y,h*.84-.055,.008,f.y));
 return c*mix(j,1.06,b)*(1.-.35*bb);}
`;
const BAIE =
  DESSIN +
  `
varying vec2 vQ;varying vec4 vD;varying vec3 vC,vM,vV,vS;varying vec4 vK;varying vec3 vUu;varying float vF;
uniform vec3 uCH,uCZ;float gOmb,vFx;vec3 gN;
vec3 vitre(vec2 p,float w,float h,float sd,vec3 V){
 float fr=.10+.75*pow(1.-clamp(V.z,0.,1.),3.);vec3 cie=mix(uCH,uCZ,clamp(.25-V.y*.9,0.,1.));
 vec3 c=mix(vec3(.030,.036,.042),cie*.62,clamp(fr+.10,0.,1.));
 float r=h1(sd*.173);if(r<.55){float pl=.5+.5*sin(p.x*46.+sd)*(1.-smoothstep(.008,.03,vFx));float bord=smoothstep(w*.10,w*.20,abs(p.x));c=mix(c,vec3(.56,.54,.49)*(.72+.28*pl),bord*.55*(r<.3?1.:.6));}
 return c;}
vec3 fenetre(vec2 p,float w,float h,vec3 me,vec2 f,float sd,vec3 V,out float lum){
 float nv=w<.66?1.:w<1.75?2.:floor(w/.85+.5),lv=w/nv,k=mod(p.x+w*.5,lv);
 float m=max(max(bande(p.y,0.,.075,f.y),bande(p.y,h,.06,f.y)),max(bande(k,0.,.058,f.x),bande(k,lv,.058,f.x)));
 if(h>1.15&&nv<2.5)m=max(m,max(bande(p.y,h*.37,.013,f.y),bande(p.y,h*.69,.013,f.y)));
 vec3 c=mix(vitre(p,w,h,sd,V),me,m);lum=(1.-m)*step(.52,h1(sd*.311+.7));return c;}
vec3 fond(float ty,vec2 p,float w,float h,vec3 me,vec2 f,float sd,float st,vec3 V,out float lum){
 lum=0.;
 if(ty<1.5||ty>8.5&&ty<10.5)return fenetre(p,w,h,me,f,sd,V,lum);
 if(ty<2.5){float l=w*.5;vec2 q=vec2(mod(p.x+l,l),p.y);vec3 c=volet(q,l,h,me,st,f);return c*(1.-.7*bande(p.x,0.,.007,f.x));}
 if(ty<3.5){float s=fract(p.y/.062);float a=1.-smoothstep(.015,.06,f.y);return me*mix(.93,.78+.28*s,a)*(1.-.4*bande(p.y,0.,.03,f.y));}
 if(ty<4.5){float x=abs(p.x);float pv=h>2.25?h-.32:h;if(p.y>pv){float m=max(bande(p.y,pv,.035,f.y),max(bande(x,w*.5,.06,f.x),bande(p.y,h,.05,f.y)));lum=(1.-m)*step(.6,h1(sd*.271));return mix(vitre(p,w,h,sd,V),me,m);}
  vec2 q=vec2(w>1.15?abs(x-w*.25):x,mod(p.y,pv/3.)-pv/6.);vec2 d=vec2(w>1.15?w*.25-.11:w*.5-.13,pv/6.-.075);float pa=boite(q,vec2(0),d,f),pi=boite(q,vec2(0),d-.028,f);
  vec3 c=me*(1.-.30*(pa-pi))*(1.+.05*pi);if(w>1.15)c*=1.-.6*bande(p.x,0.,.006,f.x);c*=1.-.5*bande(x,w*.5,.02,f.x);
  return mix(c,vec3(.55,.5,.38),boite(p,vec2(w*.5-.09,1.02),vec2(.014,.05),f));}
 if(ty<5.5){float nv=w<1.05?1.:floor(w/.85+.5),lv=w/nv,k=mod(p.x+w*.5,lv);float m=max(max(bande(k,0.,.065,f.x),bande(k,lv,.065,f.x)),max(bande(p.y,h,.06,f.y),bande(p.y,.14,.16,f.y)));m=max(m,bande(p.y,h*.46,.022,f.y));lum=(1.-m)*step(.45,h1(sd*.271));return mix(vitre(p,w,h,sd,V),me,m);}
 if(ty<6.5){float s=fract(p.y/.52);float a=1.-smoothstep(.02,.12,f.y);return me*(1.-.30*a*(1.-smoothstep(.0,.035,min(s,1.-s))))*(.97+.03*sin(p.x*60.)*(1.-smoothstep(.01,.03,f.x)));}
 if(ty<7.5){float s=fract(p.x/.14);float a=1.-smoothstep(.012,.05,f.x);vec3 c=me*(1.-.38*a*smoothstep(.40,.48,abs(s-.5)));return c*(1.-.7*bande(p.x,0.,.01,f.x));}
 if(ty<8.5){float nv=max(1.,floor(w/1.25+.5)),lv=w/nv,k=mod(p.x+w*.5,lv);float m=max(max(bande(k,0.,.045,f.x),bande(k,lv,.045,f.x)),max(bande(p.y,h,.10,f.y),bande(p.y,0.,.30,f.y)));
  // ce que la vitre renvoie de la rue : trottoir, façades d'en face, ciel ; et un intérieur sombre derrière
  vec2 r=vec2(p.x+V.x/V.z*1.6,p.y);float fac=smoothstep(.0,.35,vn(vec2(r.x*.55+sd,3.))-.35);vec3 rue=mix(vec3(.36,.33,.29),mix(vec3(.20,.16,.13),vec3(.33,.26,.20),vn(r*vec2(1.7,1.1)+sd)),smoothstep(.55,1.0,p.y));
  rue=mix(rue,mix(uCH,uCZ,.35)*.7,smoothstep(1.7+.7*fac,2.1+.7*fac,p.y));float et=(1.-smoothstep(.01,.05,f.y))*bande(mod(p.y,.46),.02,.018,f.y)*step(p.y,1.9);vec3 int_=mix(vec3(.035,.032,.030),vec3(.20,.14,.09),et*.7);
  vec3 v=mix(int_,rue,.42);float ob=smoothstep(.45,.75,vn(vec2(p.x*3.3+sd,floor(p.y/.46)*7.)))*step(fract(p.y/.46),.62)*step(p.y,1.9);lum=(1.-m)*(.80-.45*ob)*mix(.62,1.,smoothstep(.2,2.2,p.y))*(1.-.5*et);return mix(v,me,m);}
 // horloge
 float r=length(p-vec2(0,h*.5))/(h*.5);vec3 c=mix(me,vec3(.12),smoothstep(.90,.93,r));vec2 q=p-vec2(0,h*.5);float an=atan(q.x,q.y);float t=abs(fract(an/6.2832*12.+.5)-.5);c=mix(c,vec3(.1),step(.72,r)*step(r,.86)*(1.-smoothstep(.05,.09,t)));
 c=mix(c,vec3(.08),max(boite(q,vec2(0,h*.16),vec2(.014,h*.17),f),boite(q,vec2(h*.10,.0),vec2(h*.11,.018),f)));return c;}
`;
function baies() {
  const m = new T.MeshStandardMaterial({roughness: 0.86, metalness: 0});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {uProv: U.prov, uNuit: U.nuit, uSol: U.soleil, uCH: U.cielH, uCZ: U.cielZ});
    s.vertexShader =
      'attribute vec4 iD,iK,iC,iM;varying vec2 vQ;varying vec4 vD,vK;varying vec3 vC,vM,vV,vS,vUu;varying float vF;uniform vec3 uSol;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
   {float e=iK.a;vQ=vec2(position.x*(iD.x+2.*e),(position.y+.5)*(iD.y+2.*e)-e);vD=iD;vK=iK;vC=iC.rgb;vM=iM.rgb;vF=iM.a;vec3 uu=normalize(instanceMatrix[0].xyz),nn=instanceMatrix[2].xyz;vUu=uu;vec3 w=cameraPosition-(instanceMatrix*vec4(position,1.)).xyz;vV=vec3(dot(w,uu),w.z,dot(w,nn));vS=vec3(dot(uSol,uu),uSol.z,dot(uSol,nn));}`,
      );
    s.fragmentShader =
      'uniform float uProv,uNuit;\n' +
      BRUIT +
      BOITE +
      BAIE +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `vec3 lueur=vec3(0);gOmb=1.;gN=vec3(0,0,1);{
    vec2 q=vQ;float w=vD.x,h=vD.y,ty=floor(vD.z+.5),st=fract(vD.z+.05)>.3?2.:1.,sd=floor(vD.w+.5),xl=w*.5,e=vK.a;vec2 f=max(fwidth(q),vec2(1e-4));vFx=f.x;vec3 V=normalize(vV);V.z=max(V.z,.06);
    bool rond=ty>9.5,arc=ty>6.5&&ty<7.5;float dd;   // dd : distance signée au bord de l'ouverture, positive dedans
    if(rond)dd=xl-length(q-vec2(0,xl));else{dd=min(xl-abs(q.x),min(q.y,h-q.y));if(arc){float hr=min(xl,h*.5),hc=h-hr;if(q.y>hc){vec2 p=vec2(q.x,(q.y-hc)*xl/hr);dd=min(dd,xl-length(p));}}}
    vec3 c;
    if(dd<0.){if(e<.001||dd<-e)discard;c=vK.rgb*(1.-.22*smoothstep(-e+.02,-e,dd));c*=.96+.06*vn(q*17.);if(arc||rond){float a=arc?atan(q.x,q.y-(h-min(xl,h*.5))):atan(q.x,q.y-xl);float k=abs(fract(a*2.2+.5)-.5);c*=1.-.20*smoothstep(.06,.02,k)*step(h-xl,q.y);}}
    else{
     float D=ty<1.5?.17:ty<2.5?.045:ty<3.5?.11:ty<4.5?.14:ty<5.5?.15:ty<6.5?.12:ty<7.5?.22:ty<8.5?.20:ty<9.5?.17:ty<10.5?.25:.02;
     vec2 p=q-V.xy/V.z*D;float dedans;bool fd;
     if(rond){fd=length(p-vec2(0,xl))<xl;}else fd=abs(p.x)<xl&&p.y>0.&&p.y<h;
     float prof=D;vec2 hp=p;
     if(fd){float lum;c=fond(ty,p,w,h,vC,f,sd,st,V,lum);lueur=lum*uNuit*vec3(1.,.72,.38)*.55;}
     else{vec3 r=-V;float tx=r.x>0.?(xl-q.x)/r.x:(-xl-q.x)/min(r.x,-1e-4),tz=r.y>0.?(h-q.y)/r.y:-q.y/min(r.y,-1e-4),t=min(tx,tz);prof=min(D,-r.z*t);hp=q+r.xy*t;gN=rond?normalize(vec3(vec2(0,xl)-hp,.001)):tx<tz?vec3(-sign(r.x),0,0):vec3(0,-sign(r.y),0);c=(e>.001?vK.rgb:vM)*.96;if(gN.y>.5)c=mix(c,lin(vec3(.70,.52,.42)),.55);}
     c*=mix(1.,.80,prof/D*step(.03,D))*(1.-.35*smoothstep(.10,.0,h-hp.y)*step(.1,D));
     if(vS.z>.015){vec2 ps=hp+vS.xy/vS.z*prof;float g=min(xl-abs(ps.x),h-ps.y);gOmb=smoothstep(-.006-f.x,.006+f.x,g);}else gOmb=0.;
     if(ty>8.5&&ty<9.5){float b=max(bande(mod(q.x+xl,.125),.0625,.009,f.x),max(bande(q.y,h*.12,.010,f.y),max(bande(q.y,h*.5,.010,f.y),bande(q.y,h*.88,.010,f.y))));float mo=1.-smoothstep(.02,.07,f.x);b=mix(.16,b,mo);c=mix(c,lin(vec3(.20,.20,.21)),b);}
    }
    if(vF<.5){c=platre()*mix(.66,1.,smoothstep(.0,.40,dot(c,vec3(.33))));lueur*=.6;}   // inventé
    if(uProv>.5){float g=dot(c,vec3(.3,.55,.15));c=mix(lin(vec3(.80,.62,.34)),lin(vec3(.13,.42,.60)),vF)*(.35+1.1*sqrt(g));}
    diffuseColor.rgb=c;}`,
        )
        .replace('#include <normal_fragment_maps>', '{vec3 nn=vec3(vUu.y,-vUu.x,0.);normal=normalize((viewMatrix*vec4(gN.x*vUu+gN.y*vec3(0,0,1)+gN.z*nn,0.)).xyz);}')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lueur;')
        .replace(
          '#include <lights_fragment_begin>',
          T.ShaderChunk.lights_fragment_begin.replace(
            'getDirectionalLightInfo( directionalLight, directLight );',
            'getDirectionalLightInfo( directionalLight, directLight );directLight.color*=gOmb;',
          ),
        );
  };
  m.customProgramCacheKey = () => 'baies';
  return m;
}
function boites() {
  const m = new T.MeshStandardMaterial({roughness: 0.9, metalness: 0});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {uProv: U.prov});
    s.vertexShader =
      'attribute vec4 iT;varying vec4 vT;varying vec3 vL,vNo,vTa;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
   vT=iT;vTa=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vL=(position+.5)*vTa;vNo=normal;`,
      );
    s.fragmentShader =
      'uniform float uProv;varying vec4 vT;varying vec3 vL,vNo,vTa;\n' +
      BRUIT +
      BOITE +
      DESSIN +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
   {vec3 c=diffuseColor.rgb;float st=floor(vT.x+.5);vec2 q=abs(vNo.y)>.5?vL.xz:abs(vNo.x)>.5?vL.yz:vL.xy;vec2 f=max(fwidth(q),vec2(1e-4));bool face=abs(vNo.y)>.5;
   if(st>.5&&st<2.5){if(face)c=volet(vL.xz,vTa.x,vTa.z,c,st,f);else c*=.9;}
   else if(st<3.5&&st>2.5)c*=.93+.10*vn(q*5.+vT.y)+.05*vn(q*21.);
   else if(st<5.5&&st>3.5){c*=.95+.07*vn(vL.xy*3.+vT.y);if(st>4.5){float s=fract(vL.x/.34);c=mix(c,lin(vec3(.52,.50,.47)),smoothstep(.48,.5,abs(s-.5)*2.)*.8);}}
   else if(st<6.5&&st>5.5){if(face){vec2 p=vL.xz-vec2(vTa.x*.34,vTa.z*.5);float r=length(p)/(vTa.z*.42);c=mix(c,c*.42,step(r,1.)*(.55+.45*step(.5,fract(r*5.))));c=mix(c,c*.8,step(.70,vL.x/vTa.x)*step(.5,fract(vL.z/.05)));}}
   else if(st<7.5&&st>6.5){float s=fract(vL.x/.2);c*=.62+.55*sin(s*3.1416);}
   else if(st<8.5&&st>7.5){float n=vn(vL.xz*17.+vL.y*9.)*.6+vn(vL.xz*43.)*.4;c*=.55+.8*n;}
   if(vT.w<.5)c=platre()*mix(.84,1.02,smoothstep(.0,.45,dot(c,vec3(.33))));
   if(uProv>.5){float g=dot(c,vec3(.3,.55,.15));c=mix(lin(vec3(.80,.62,.34)),lin(vec3(.13,.42,.60)),vT.w)*(.35+1.1*sqrt(g));}
   diffuseColor.rgb=c;}`,
      );
  };
  m.customProgramCacheKey = () => 'boites';
  return m;
}
function grilles() {
  const m = new T.MeshStandardMaterial({roughness: 0.7, metalness: 0, side: T.DoubleSide, transparent: true, depthWrite: false});
  m.onBeforeCompile = s => {
    s.vertexShader =
      'varying vec2 vG;varying vec2 vT2;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
   vT2=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));vG=(position.xy+.5)*vT2;`,
      );
    s.fragmentShader =
      'varying vec2 vG,vT2;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
   {vec2 f=max(fwidth(vG),vec2(1e-4));float k=mod(vG.x,.115);float b=clamp(.5-(abs(k-.0575)-.0085)/f.x,0.,1.);b=mix(.15,b,1.-smoothstep(.025,.075,f.x));float t=max(clamp(.5-(abs(vG.y-.07)-.014)/f.y,0.,1.),clamp(.5-(abs(vG.y-vT2.y+.02)-.022)/f.y,0.,1.));t=max(t,max(clamp(.5-(vG.x-.02)/f.x,0.,1.),clamp(.5-(vT2.x-vG.x-.02)/f.x,0.,1.)));float a=max(b,t);if(a<.02)discard;diffuseColor.a=a;}`,
      );
  };
  m.customProgramCacheKey = () => 'grilles';
  return m;
}
// ---- construction
export function facades(F) {
  const groupe = new T.Group(),
    mailles = new Map(),
    pal = F.pal.map(lin),
    textes = [];
  const sous = [new T.Group(), new T.Group()]; // murs sans photo ; murs qui en ont une, masqués quand on la montre
  groupe.add(...sous);
  groupe.userData.photo = sous[1];
  const maille = (x, y, ph) => {
    const k = Math.floor(x / MAILLE) + ',' + Math.floor(y / MAILLE) + ',' + ph;
    let m = mailles.get(k);
    if (!m) mailles.set(k, (m = {b: [], o: [], g: [], ph}));
    return m;
  };
  let nb = 0;
  for (const [ib, lu, ax, ay, ux, uy, zs, L, cm, E, ph = 0] of F.murs) {
    const nx = uy,
      ny = -ux,
      mur = pal[cm],
      M = maille(ax + (ux * L) / 2, ay + (uy * L) / 2, ph);
    const P = (x, z, d) => [ax + ux * x + nx * d, ay + uy * x + ny * d, zs + z];
    // boîte : centre, tailles (le long du mur, en saillie, en hauteur), inclinaison autour du mur, couleur, style
    const boite = (x, z, d, l, p, h, c, st = 0, inc = 0, sd = 0) => {
      const q = P(x, z, d),
        co = Math.cos(inc),
        si = Math.sin(inc);
      M.b.push([[-ux * l, -uy * l, 0, nx * co * p, ny * co * p, -si * p, nx * si * h, ny * si * h, co * h, ...q], c, [st, sd, 0, lu]]);
    };
    const grille = (x0, d0, x1, d1, z, h, c) => {
      const a = P(x0, z, d0),
        b = P(x1, z, d1),
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy);
      M.g.push([[dx, dy, 0, 0, 0, h, dy / l, -dx / l, 0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] + h / 2], lu ? c : [0.6, 0.59, 0.57]]);
    };
    for (const [t, xi, zi, li, hi, ci, st, ki, mi] of E) {
      const x = xi / 100,
        z = zi / 100,
        l = li / 100,
        h = hi / 100,
        c = pal[ci],
        k = ki >= 0 ? pal[ki] : null,
        sd = (Math.abs(ib * 31 + xi * 7 + zi * 13) % 997) | 0,
        re = mi >= 0 ? pal[mi] : mur;
      const ty = TYPE[t];
      if (ty) {
        nb++;
        const pierre = t == 'A' && !k,
          e = k ? 0.11 : pierre ? 0.16 : 0,
          joint = t == 'o' ? pal[0] : c,
          q = P(x, z + h / 2, 0.035);
        if (t != 'f' || e)
          M.o.push([
            [ux * (l + 2 * e), uy * (l + 2 * e), 0, 0, 0, h + 2 * e, nx, ny, 0, ...q],
            [l, h, ty + (st == 'l' ? 0.3 : 0), sd],
            [...(k || (pierre ? [0.42, 0.37, 0.3] : [0, 0, 0])), e],
            [...joint, 1],
            [...re, lu],
          ]);
        if (t == 'o') {
          const v = Math.min(l / 2, 0.62),
            s = st == 'l' ? 2 : 1,
            y = e + 0.02;
          boite(x - l / 2 - y - v / 2, z + h / 2, 0.058, v, 0.04, h + 0.02, c, s, 0, sd);
          boite(x + l / 2 + y + v / 2, z + h / 2, 0.058, v, 0.04, h + 0.02, c, s, 0, sd);
        }
        if (t == 'f') {
          const n = l < 0.7 ? 1 : 2,
            v = l / n;
          for (let i = 0; i < n; i++) boite(x - l / 2 + v * (i + 0.5), z + h / 2, 0.052, v - 0.012, 0.036, h, c, st == 'l' ? 2 : 1, 0, sd);
        } // volets fermés, au nu du mur
        if ('ofng'.includes(t) && l < 3.2 && z > 0.3) boite(x, z - 0.03, 0.055, l + 0.14 + 2 * e, 0.11, 0.055, k || [0.5, 0.36, 0.28], 3, 0, sd);
        if (t == 'O') boite(x, z + h / 2, 0.0, 0.045, 0.03, h, [0.85, 0.82, 0.76], 0);
      } else if (t == 'S') {
        const inc = 0.4,
          p = h / Math.cos(inc);
        boite(x, z - (Math.sin(inc) * p) / 2, h / 2, l, p, 0.03, c, st == 'r' ? 5 : 4, inc, sd);
        boite(x, z - Math.tan(inc) * h - 0.1, h, l, 0.02, 0.2, c, st == 'r' ? 5 : 4, 0, sd);
        boite(x, z + 0.04, 0.07, l, 0.13, 0.12, [0.62, 0.6, 0.56], 0);
      } else if (t == 'B') {
        const d = h;
        if (d < 0.36) grille(x - l / 2, Math.max(0.05, d), x + l / 2, Math.max(0.05, d), z, 1, c);
        else {
          boite(x, z - 0.08, d / 2, l, d, 0.16, st == 'b' ? c : re, 3, 0, sd);
          const hb = st == 'b' ? 0.62 : 0,
            cg = st == 'b' ? [0.1, 0.085, 0.075] : c;
          if (hb) {
            boite(x, z + hb / 2, d - 0.06, l, 0.12, hb, c, 3, 0, sd);
            boite(x - l / 2 + 0.06, z + hb / 2, d / 2, 0.12, d, hb, c, 3);
            boite(x + l / 2 - 0.06, z + hb / 2, d / 2, 0.12, d, hb, c, 3);
          }
          const hg = 1.02 - hb;
          grille(x - l / 2, d - 0.05, x + l / 2, d - 0.05, z + hb, hg, cg);
          grille(x - l / 2 + 0.03, 0.02, x - l / 2 + 0.03, d - 0.05, z + hb, hg, cg);
          grille(x + l / 2 - 0.03, 0.02, x + l / 2 - 0.03, d - 0.05, z + hb, hg, cg);
          boite(x, z + 1.02, d - 0.05, l, 0.05, 0.035, cg, 0);
        }
      } else if (t == 'T') {
        boite(x, z + 0.1, 0.24, l, 0.56, 0.07, c, 7, 0.42, sd);
        boite(x, z + 0.02, 0.12, l * 0.94, 0.22, 0.06, [0.3, 0.19, 0.12], 0);
      } else if (t == 'C') boite(x, z + h / 2, 0.24, l, 0.3, h, c, 6);
      else if (t == 'J') {
        boite(x, z + 0.09, 0.15, l, 0.2, 0.18, [0.36, 0.2, 0.13], 3);
        boite(x, z + 0.3, 0.17, l * 0.96, 0.3, 0.3, c, 8, 0, sd);
      } else if (t == 'D') boite(x, z + h / 2, 0.06, 0.085, 0.085, h, c, 0);
      else if (t == 'M') for (let i = 0; i < 5; i++) boite(x, z + (h * (i + 0.5)) / 5, 0.12 + (4 - i) * 0.14, l, 0.24 + (4 - i) * 0.28, h / 5, c, 3);
      else if (t == 'E') {
        boite(x, z + h / 2, 0.045, l, 0.07, h, c, 0);
        if (st) textes.push({ph, t: st, c: F.pal[ki], q: [P(x - l / 2, z, 0.086), P(x + l / 2, z, 0.086)], l, h, b: c});
      } else if (t == 'V') textes.push({ph, t: st, c: F.pal[ki], q: [P(x - l / 2, z, (mi || 130) / 100), P(x + l / 2, z, (mi || 130) / 100)], l, h, b: c}); // texte sur le lambrequin d'un store
    }
  }
  const sph = (l, r) => {
    const b = new T.Box3();
    for (const [m] of l) b.expandByPoint(new T.Vector3(m[9], m[10], m[11]));
    const s = b.getBoundingSphere(new T.Sphere());
    s.radius += r;
    return s;
  };
  const mb = baies(),
    mc = boites(),
    mg = grilles(),
    cube = new T.BoxGeometry(1, 1, 1),
    plan = new T.PlaneGeometry(1, 1);
  const matrice = (o, l) => {
    const a = o.instanceMatrix.array;
    l.forEach(([m], i) => a.set([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, m[9], m[10], m[11], 1], i * 16));
  };
  const attr = (g, n, l, j) => {
    const t = l[0][j].length,
      a = new Float32Array(l.length * t);
    l.forEach((e, i) => a.set(e[j], i * t));
    g.setAttribute(n, new T.InstancedBufferAttribute(a, t));
  };
  const teinte = (o, l) => {
    const a = new Float32Array(l.length * 3);
    l.forEach((e, i) => a.set(e[1], i * 3));
    o.instanceColor = new T.InstancedBufferAttribute(a, 3);
  };
  const pose = (o, l, r, ph) => {
    matrice(o, l);
    o.boundingSphere = sph(l, r);
    o.matrixAutoUpdate = false;
    o.receiveShadow = true;
    sous[ph].add(o);
    return o;
  };
  let n = {b: 0, o: 0, g: 0};
  for (const M of mailles.values()) {
    if (M.o.length) {
      const g = plan.clone();
      attr(g, 'iD', M.o, 1);
      attr(g, 'iK', M.o, 2);
      attr(g, 'iC', M.o, 3);
      attr(g, 'iM', M.o, 4);
      pose(new T.InstancedMesh(g, mb, M.o.length), M.o, 3, M.ph);
      n.o += M.o.length;
    }
    if (M.b.length) {
      const g = cube.clone();
      attr(g, 'iT', M.b, 2);
      const o = pose(new T.InstancedMesh(g, mc, M.b.length), M.b, 5, M.ph);
      teinte(o, M.b);
      o.castShadow = true;
      n.b += M.b.length;
    }
    if (M.g.length) {
      const o = pose(new T.InstancedMesh(plan, mg, M.g.length), M.g, 5, M.ph);
      teinte(o, M.g);
      o.renderOrder = 3;
      n.g += M.g.length;
    }
  }
  if (textes.length) enseignes(textes).forEach((o, ph) => o && sous[ph].add(o));
  Object.assign(groupe.userData, n, {baies: nb});
  return groupe;
}
// ---- enseignes : une seule image pour tous les textes, et deux lots, comme les façades
function enseignes(L) {
  const R = 64,
    W = 1024,
    H = 2048,
    t = document.createElement('canvas');
  t.width = W;
  t.height = H;
  const g = t.getContext('2d'),
    lots = [0, 1].map(() => ({p: [], u: [], ix: [], no: []}));
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  L.slice(0, H / R).forEach((e, i) => {
    const y = i * R,
      larg = Math.min(W, (R * e.l) / e.h),
      f = new T.Color(...e.b);
    g.fillStyle = '#' + f.getHexString();
    g.fillRect(0, y, W, R);
    g.fillStyle = '#' + e.c;
    let s = 46;
    const police = /Pain|Table|Atelier/.test(e.t) ? 'italic 600 #px Georgia,serif' : '600 #px Arial,Helvetica,sans-serif';
    do g.font = police.replace('#', s--);
    while (g.measureText(e.t).width > larg * 0.92 && s > 12);
    g.fillText(e.t, larg / 2, y + R / 2 + 2);
    const {p, u, ix, no} = lots[e.ph],
      k = p.length / 3,
      [a, b] = e.q,
      u1 = larg / W,
      v0 = 1 - (y + R - 1) / H,
      v1 = 1 - (y + 1) / H,
      d = [b[0] - a[0], b[1] - a[1]],
      n = Math.hypot(...d);
    p.push(...a, ...b, b[0], b[1], b[2] + e.h, a[0], a[1], a[2] + e.h);
    u.push(0, v0, u1, v0, u1, v1, 0, v1);
    for (let j = 0; j < 4; j++) no.push(d[1] / n, -d[0] / n, 0);
    ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
  });
  const x = new T.CanvasTexture(t);
  x.colorSpace = T.SRGBColorSpace;
  x.anisotropy = 8;
  const m = new T.MeshStandardMaterial({map: x, emissiveMap: x, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.8});
  return lots.map(({p, u, ix, no}) => {
    if (!ix.length) return null;
    const q = new T.BufferGeometry();
    q.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    q.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
    q.setAttribute('normal', new T.Float32BufferAttribute(no, 3));
    q.setIndex(ix);
    const o = new T.Mesh(q, m);
    o.receiveShadow = true;
    o.userData.enseignes = m;
    return o;
  });
}
