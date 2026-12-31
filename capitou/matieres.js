// Matières : façades (dessinées, photo ou par règles), toits, sols. Tout est calculé dans la carte graphique, sauf les planches de façades.
import * as T from "./lib/three.module.js";
// habillage des façades (mode) : 0 en volume, 1 dessiné, 2 photo
export const U = {
  mode: {value: 0},
  prov: {value: 0},
  nuit: {value: 0},
  lampes: {value: 1},
  orthoD: {value: null}, // couleurs du sol, d'après la photo aérienne
  marques: {value: null}, // marquages au sol et pavage neuf
  toits: {value: null}, // planche des toits, d'après l'ortho THR
  photo: {value: null}, // la photo elle-même, pour comparer
  objets: {value: 1}, // mobilier et arbres visibles aussi du côté photo
  volet: {value: 1e6}, // colonne de l'écran à partir de laquelle on voit la photo
  soleil: {value: new T.Vector3(0, 0, 1)},
  cielH: {value: new T.Color('#d3e3ee')},
  cielZ: {value: new T.Color('#4f8fd0')},
};
export const BRUIT = `
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=mod(p,1013.);return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
`;
export const BOITE = `
float boite(vec2 p,vec2 c,vec2 d,vec2 f){vec2 q=(abs(p-c)-d)/f;return clamp(.5-max(q.x,q.y),0.,1.);}
`;
const REGLE =
  BOITE +
  `
vec3 enduit(vec2 p,vec3 mur,float sd,vec2 f){float a=1.-smoothstep(.03,.25,max(f.x,f.y));float n=vn(p*3.1+sd)*.5+vn(p*11.+sd)*.3+vn(p*37.)*.2*a;mur*=.955+.09*n;return mur*mix(1.,.93,smoothstep(.55,.0,p.y));}
vec3 pierre(vec2 p,vec3 c,vec2 f){float a=1.-smoothstep(.02,.12,max(f.x,f.y));float r=floor(p.y/.21+.35*vn(vec2(p.x*1.3,floor(p.y/.21))));float x=p.x/.34+h1(r*3.7)*5.;float k=floor(x);vec2 g=vec2(fract(x),fract(p.y/.21+.35*vn(vec2(p.x*1.3,floor(p.y/.21)))));float j=max(smoothstep(.40,.48,abs(g.x-.5)),smoothstep(.36,.47,abs(g.y-.5)));float t=h2(vec2(k,r));vec3 s=c*mix(1.,.72+.50*t,a);s=mix(s,s*vec3(1.08,.96,.84),step(.6,h2(vec2(k+9.,r)))*a);s*=.94+.12*vn(p*13.);return mix(s,c*1.12,j*a*.7);}
vec3 genoise(vec3 c,float d,float x,vec2 f){ // deux rangs de tuiles sous le toit
 if(d>.36)return mix(c*.80,c,smoothstep(.36,.95,d));float a=1.-smoothstep(.03,.10,f.x);float rg=floor(d/.17),y=fract(d/.17),u=fract(x/.20+.5*rg)-.5;float r=length(vec2(u*2.,(1.-y)*1.05));vec3 te=lin(vec3(.74,.47,.34));float cr=smoothstep(1.02,.90,r)*smoothstep(.62,.74,r);vec3 g=mix(lin(vec3(.40,.24,.18)),te,cr);g=mix(g,te*1.02,step(1.02,r)*.75);return mix(te*.72,g,a)*(rg<.5?.80:1.)*(d<.03?.6:1.);}
vec3 regle(vec2 p,float L,float H,float sd,float ty,vec3 mur,vec2 f,out float lum){
 lum=0.;f=clamp(f,vec2(.004),vec2(.6));vec3 c=enduit(p,mur,sd,f);if(ty<.5)return c;
 float nst=max(1.,floor(H/2.75+.2)),hs=H/nst,st=floor(p.y/hs),y=p.y-st*hs;if(st<0.||st>=nst)return c;
 float nb=max(1.,floor((L-.4)/(ty>2.5?3.3:2.9))),bw=L/nb,b=floor(clamp(p.x/bw,0.,nb-1.)),x=p.x-(b+.5)*bw;vec2 q=vec2(x,y);
 float r=h2(vec2(b*7.+sd*3.1,st*5.+sd*1.7)),rb=h1(sd*1.31+3.),rl=h2(vec2(b+sd,st*3.+sd*2.3));
 vec3 vol=rb<.22?vec3(.30,.43,.36):rb<.42?vec3(.43,.53,.62):rb<.58?vec3(.40,.27,.20):rb<.72?vec3(.62,.68,.64):rb<.86?vec3(.88,.87,.83):vec3(.24,.32,.42);vol=lin(vol);
 vec3 verre=mix(lin(vec3(.23,.28,.33)),lin(vec3(.52,.58,.62)),.35+.3*smoothstep(1.,2.4,y)),cadre=lin(vec3(.93,.92,.89)),trait=c*.45;
 if(ty>2.5){ // résidence
  float bal=step(.38,h2(vec2(b*3.+sd,sd)));
  if(bal>.5){float lg=boite(q,vec2(0,hs*.5-.02),vec2(bw*.44,hs*.5-.16),f);vec3 fond=mix(c*.55,verre,boite(q,vec2(-.1*bw,1.25),vec2(bw*.26,1.05),f));c=mix(c,fond*mix(.72,1.,smoothstep(hs,.6,y)),lg);
   float gc=boite(q,vec2(0,.5),vec2(bw*.46,.5),f);vec3 g=rb<.5?mur*.97:mix(mur*.35,mur,step(.5,fract(x*7.)));float fn=1.-smoothstep(.05,.2,f.x);g=rb<.5?g:mix(mur*.66,g,fn);c=mix(c,g,gc);c=mix(c,trait,boite(q,vec2(0,1.02),vec2(bw*.46,.025),f)*.7);lum=lg*(1.-gc)*step(.62,rl)*.8;}
  else{float w=boite(q,vec2(0,1.55),vec2(.62,.62),f);c=mix(c,trait,boite(q,vec2(0,1.55),vec2(.68,.68),f)*.6);c=mix(c,verre,w);c=mix(c,cadre,boite(q,vec2(0,1.55),vec2(.025,.62),f));lum=w*step(.6,rl);}
  c=mix(c,trait,boite(q,vec2(0,0.),vec2(bw,.03),f)*.35);return c;}
 float pr=ty<1.5?.36:.86;
 if(st<.5){ // rez-de-chaussée
  if(ty>1.5&&r<.30){float d=boite(q,vec2(0,1.05),vec2(.5,1.08),f);vec3 bo=lin(mix(vec3(.42,.28,.18),vec3(.30,.38,.36),step(.5,h1(sd+b))));c=mix(c,trait,boite(q,vec2(0,1.08),vec2(.6,1.18),f)*.45);bo*=mix(1.,.86+.14*step(.06,abs(fract((y+.1)/.62)-.5)),1.-smoothstep(.02,.1,f.y));return mix(c,bo,d);}
  if(ty>1.5&&r<.48&&bw>2.7){float d=boite(q,vec2(0,1.12),vec2(1.18,1.12),f);vec3 ga=lin(vec3(.86,.85,.82))*(.9+.1*step(.08,fract(y*3.2)));c=mix(c,trait,boite(q,vec2(0,1.14),vec2(1.24,1.18),f)*.45);return mix(c,ga,d);}
  if(r>pr)return c;float w=boite(q,vec2(0,1.55),vec2(.38,.48),f);c=mix(c,trait,boite(q,vec2(0,1.55),vec2(.45,.55),f)*.5);c=mix(c,verre,w);float gr=(1.-smoothstep(.02,.08,f.x))*step(.8,fract(x*8.));c=mix(c,trait*.5,w*gr);lum=w*step(.66,rl);return c;}
 if(r>pr||hs<2.1)return c;
 vec2 cw=vec2(0,1.5),dw=vec2(.44,.64);float w=boite(q,cw,dw,f);c=mix(c,trait,boite(q,cw,dw+.055,f)*.55);
 float fer=step(.70,rl);vec3 lame=vol*(.88+.12*mix(.5,step(.35,fract(y*14.)),1.-smoothstep(.015,.05,f.y)));
 if(fer>.5){c=mix(c,lame,w);c=mix(c,vol*.4,boite(q,cw,vec2(.012,.64),f));}
 else{c=mix(c,verre,w);c=mix(c,cadre,w*max(boite(q,cw,vec2(.03,.64),f),max(boite(q,cw+vec2(0,.12),vec2(.44,.02),f),1.-boite(q,cw,dw-.05,f))));float v=max(boite(q,vec2(-.70,1.5),vec2(.23,.66),f),boite(q,vec2(.70,1.5),vec2(.23,.66),f))*step(1.95,bw);c=mix(c,trait,max(boite(q,vec2(-.68,1.47),vec2(.25,.68),f),boite(q,vec2(.70,1.47),vec2(.25,.68),f))*.35*step(1.95,bw));c=mix(c,lame,v);lum=w*step(.42,rl)*step(rl,.70);}
 c=mix(c,lin(vec3(.70,.60,.50))*.9,boite(q,vec2(0,.82),vec2(.52,.035),f));return c;}
`;
function greffe(m, vs, vm, fs, fm, extra = {}) {
  m.onBeforeCompile = s => {
    Object.assign(
      s.uniforms,
      {uMode: U.mode, uProv: U.prov, uNuit: U.nuit, uLampes: U.lampes, uOrthoD: U.orthoD, uMarques: U.marques, uToits: U.toits, uPhoto: U.photo, uVolet: U.volet},
      extra,
    );
    s.vertexShader = vs + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vm);
    s.fragmentShader =
      'uniform float uMode,uProv,uNuit,uLampes,uVolet;uniform sampler2D uOrthoD,uMarques,uToits,uPhoto;\n' +
      BRUIT +
      fs +
      '\n' +
      s.fragmentShader
        .replace('#include <map_fragment>', fm)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lueur;');
  };
  return m;
}
const base = (o = {}) => new T.MeshStandardMaterial({roughness: 0.94, metalness: 0, flatShading: true, ...o});
/** murs : page = planche de façades, ou null pour les murs sans photo */
export function mur(page) {
  const m = greffe(
    base(),
    `attribute vec2 aU;attribute vec4 aA,aC;attribute vec2 aT;attribute float aH;varying vec2 vU,vT;varying vec4 vA,vC;varying float vH;`,
    `vU=aU*.01;vA=aA*vec4(.1,.1,1.,1.);vC=aC;vT=aT;vH=aH*.01;`,
    `varying vec2 vU,vT;varying vec4 vA,vC;varying float vH;uniform sampler2D uPD,uPP;uniform float uA;` + REGLE,
    `vec3 lueur=vec3(0);{vec2 f=fwidth(vU)*1.2;float lum=0.;vec3 mur=lin(vC.rgb),c;float L=floor(vA.x*10.+.5)*.1,H=floor(vA.y*10.+.5)*.1,sd=floor(vA.z+.5),ty=floor(vA.w+.5);
 float releve=step(39.5,ty);ty-=40.*releve;float ge=step(19.5,ty);ty-=20.*ge;bool vol=uMode<.5;   // drapeaux : façade relevée, génoise
 float avant=mix(1.,.80,smoothstep(H-.55,H-.02,vU.y));
 if(vol){vec2 g=clamp(f,vec2(.004),vec2(.6));c=ty>9.5?pierre(vU,mur,g):enduit(vU,mur,sd,g);c=ge>.5?genoise(c,vH,vU.x,g):c*mix(.82,1.,smoothstep(.0,.6,vH));}
 else{c=regle(vU,L,H,sd,ty,mur,f,lum)*avant;
 #ifdef PLANCHE
 c=uMode<1.5?texture2D(uPD,vT).rgb*avant:texture2D(uPP,vT).rgb;lum=0.;if(uMode<1.5){vec2 g=clamp(f,vec2(.004),vec2(.6));c*=.965+.07*(vn(vU*3.1)*.6+vn(vU*13.)*.4);}
 #endif
 }
 if(uProv>.5){float g=dot(c,vec3(.3,.55,.15));vec3 lu=lin(vec3(.13,.42,.60)),re=lin(vec3(.80,.62,.34));float k=vol?releve:0.;
 #ifdef PLANCHE
 k=1.;
 #endif
 c=mix(re,lu,k)*(.35+1.1*sqrt(g));}
 lueur=lum*uNuit*vec3(1.,.72,.38)*.55;diffuseColor.rgb=c;}`,
    page || {},
  );
  if (page) m.defines = {...m.defines, PLANCHE: 1};
  m.customProgramCacheKey = () => 'mur' + (page ? 1 : 0);
  return m;
}
// du côté photo du volet : la photo telle quelle, sans lumière ni ombre de la maquette
const PHOTO = `if(gl_FragCoord.x>uVolet){lueur=texture2D(uPhoto,(vW.xy+220.)/440.).rgb*(1.-.72*uNuit);diffuseColor.rgb=vec3(0.);}`;
export function toit() {
  const m = greffe(
    base({side: T.DoubleSide}),
    `attribute vec4 aC;attribute vec2 aT;varying vec4 vC;varying vec3 vW;varying vec2 vT;`,
    `vC=aC;vT=aT;vW=(modelMatrix*vec4(position,1.)).xyz;`,
    `varying vec4 vC;varying vec3 vW;varying vec2 vT;`,
    `vec3 lueur=vec3(0);{vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));if(n.z<0.)n=-n;vec3 c=lin(vC.rgb);
 if(vT.x+vT.y>.0002&&n.z>.3){c=texture2D(uToits,vT).rgb;
  if(vC.a>.5&&uMode<1.5){vec2 s=length(n.xy)>.04?normalize(n.xy):vec2(0,1);float e=dot(vW.xy,vec2(-s.y,s.x)),l=dot(vW.xy,s),a=1.-smoothstep(.012,.05,fwidth(e)),b=1.-smoothstep(.02,.08,fwidth(l));c*=1.+a*(.15*cos(e*28.56)-.03)-b*.12*smoothstep(.82,1.,fract(l/.36));}}   // de près, le relief des tuiles
 else c*=.97+.06*vn(vW.xy*1.7);
 if(uProv>.5)c=lin(vec3(.62,.62,.60))*(.6+.6*dot(c,vec3(.33)));diffuseColor.rgb=c;${PHOTO}}`,
  );
  m.customProgramCacheKey = () => 'toit';
  return m;
}
export function sol(type) {
  const m = greffe(
    base({flatShading: type == 5, side: T.DoubleSide}),
    `varying vec3 vW;` + (type == 6 ? `attribute float aJ;varying float vJ;` : ''),
    `vW=(modelMatrix*vec4(position,1.)).xyz;` + (type == 6 ? 'vJ=aJ;' : ''),
    `varying vec3 vW;` + (type == 6 ? 'varying float vJ;' : ''),
    `vec3 lueur=vec3(0);{vec2 p=vW.xy;vec2 uv=(p+220.)/440.;vec2 fw=fwidth(p);float f=max(fw.x,fw.y);vec3 c;float gr=vn(p*.35)*.5+vn(p*1.3)*.3+vn(p*4.)*.2;
 ${
   [
     // pavés de porphyre
     `vec2 q=mat2(.978,.208,-.208,.978)*p;float a=1.-smoothstep(.02,.09,f);float r=floor(q.y/.16);float x=q.x/.24+.5*mod(r,2.)+h1(r)*.4;vec2 k=vec2(floor(x),r);float h=h2(k);vec3 t=mix(vec3(.43,.395,.38),vec3(.56,.52,.49),h);t=mix(t,vec3(.55,.465,.40),step(.80,h2(k+7.)));t=mix(vec3(.50,.462,.44),t,a);vec2 g=abs(vec2(fract(x)-.5,fract(q.y/.16)-.5));float j=max(smoothstep(.445,.48,g.x),smoothstep(.41,.47,g.y));t=mix(t,vec3(.66,.62,.57),j*a*.8);c=lin(t*(.92+.16*gr));`,
     // enrobé : nuances et marquages lus sur la photo aérienne
     `float n=vn(p*22.)*.5+vn(p*61.)*.5;c=texture2D(uOrthoD,uv).rgb*(.9+.16*gr+.16*(n-.5)*(1.-smoothstep(.02,.12,f)));{vec2 m=texture2D(uMarques,uv).rg;float l=clamp(f*7.,.06,.5),u=.86+.2*vn(p*7.)*(1.-smoothstep(.03,.2,f));c=mix(c,lin(vec3(.92,.91,.89))*(.9+.14*gr),smoothstep(.5-l,.5+l,m.r)*u);c=mix(c,lin(vec3(.90,.72,.26))*(.9+.14*gr),smoothstep(.5-l,.5+l,m.g)*u);}`,
     `vec2 q=mat2(.978,.208,-.208,.978)*p;float a=1.-smoothstep(.02,.1,f);float r=floor(q.y/.24);float x=q.x/.38+.5*mod(r,2.);vec2 k=vec2(floor(x),r);float h=h2(k);vec3 t=mix(vec3(.735,.715,.68),vec3(.80,.785,.755),mix(.5,h,a));vec2 g=abs(vec2(fract(x)-.5,fract(q.y/.24)-.5));float j=max(smoothstep(.465,.49,g.x),smoothstep(.45,.485,g.y));t=lin(mix(t,vec3(.57,.555,.53),j*a*.75)*(.93+.12*gr));float neuf=texture2D(uMarques,uv).b;if(neuf<.99){vec3 d=texture2D(uOrthoD,uv).rgb;float v=d.g-.5*(d.r+d.b);d=mix(d*1.04,lin(vec3(.50,.58,.36)*(.8+.35*gr)),smoothstep(.004,.03,v)*.6);d*=.93+.14*vn(p*9.)*(1.-smoothstep(.05,.3,f));t=mix(d,t,smoothstep(.4,.6,neuf));}c=t;`,
     `float n=vn(p*30.)*.6+vn(p*85.)*.4;c=mix(lin(vec3(.80,.735,.62)),texture2D(uOrthoD,uv).rgb*1.02,.72)*(.9+.16*gr+.2*(n-.5)*(1.-smoothstep(.01,.08,f)));`,
     `vec3 d=texture2D(uOrthoD,uv).rgb;float v=d.g-.5*(d.r+d.b);c=mix(d*1.04,lin(vec3(.50,.58,.36)*(.8+.35*gr)),smoothstep(.004,.03,v)*.6);c*=.93+.14*vn(p*9.)*(1.-smoothstep(.05,.3,f));`,
     `c=lin(vec3(.78,.77,.75)*(.94+.1*gr));`,
     `c=lin(mix(vec3(.93,.92,.90),vec3(.90,.74,.30),vJ)*(.9+.14*gr));`,
   ][type]
 }
 if(uProv>.5)c=lin(vec3(.70,.70,.69))*(.7+.5*dot(c,vec3(.33)));diffuseColor.rgb=c;${PHOTO}}`,
  );
  m.customProgramCacheKey = () => 'sol' + type;
  if (type == 6) {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
  }
  return m;
}
export function simple(double) {
  return new T.MeshStandardMaterial({vertexColors: true, roughness: 0.92, flatShading: true, side: double ? T.DoubleSide : T.FrontSide});
}
/** du côté photo du volet, un objet (arbre, mobilier) n'apparaît que si on le demande */
export function voile(m) {
  const f = m.onBeforeCompile,
    cle = f.toString();
  m.onBeforeCompile = (s, r) => {
    f.call(m, s, r);
    s.uniforms.uVolet = U.volet;
    s.uniforms.uObjets = U.objets;
    s.fragmentShader =
      'uniform float uVolet,uObjets;\n' +
      s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(gl_FragCoord.x>uVolet&&uObjets<.5)discard;');
  };
  m.customProgramCacheKey = () => 'voile' + cle;
}
