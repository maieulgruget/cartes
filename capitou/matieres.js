// Matières : murs (enduit, ou photo de la façade), toits, sols. Tout est calculé dans la carte graphique, sauf les planches de photos.
// Chaque matière a deux aspects, fondus selon la hauteur de l'œil (U.vue) : réaliste à pied, simplifié de haut pour rester lisible.
// Ce qui est inventé garde partout une teinte de plâtre.
import * as T from "./lib/three.module.js";
// habillage des façades (mode) : 0 en volume, 1 photo
export const U = {
  mode: {value: 0},
  vue: {value: 0}, // 0 à pied, réaliste ; 1 de haut, lisible
  prov: {value: 0},
  nuit: {value: 0},
  lampes: {value: 1},
  orthoD: {value: null}, // couleurs du sol, d'après la photo aérienne
  nature: {value: null}, // nature du sol : herbe, enrobé, sous-bois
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
vec3 platre(){return lin(vec3(.905,.885,.845));}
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
`;
function greffe(m, vs, vm, fs, fm, extra = {}) {
  m.onBeforeCompile = s => {
    Object.assign(
      s.uniforms,
      {
        uMode: U.mode,
        uProv: U.prov,
        uNuit: U.nuit,
        uLampes: U.lampes,
        uOrthoD: U.orthoD,
        uMarques: U.marques,
        uToits: U.toits,
        uPhoto: U.photo,
        uVolet: U.volet,
        uVue: U.vue,
        uNature: U.nature,
      },
      extra,
    );
    s.vertexShader = vs + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vm);
    s.fragmentShader =
      'uniform float uMode,uProv,uNuit,uLampes,uVolet,uVue;uniform sampler2D uOrthoD,uMarques,uToits,uPhoto,uNature;\n' +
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
    `varying vec2 vU,vT;varying vec4 vA,vC;varying float vH;uniform sampler2D uPP;` + REGLE,
    `vec3 lueur=vec3(0);{vec2 f=clamp(fwidth(vU)*1.2,vec2(.004),vec2(.6));vec3 mur=lin(vC.rgb),c;float sd=floor(vA.z+.5),ty=floor(vA.w+.5);
 float releve=step(39.5,ty);ty-=40.*releve;float ge=step(19.5,ty);ty-=20.*ge;   // drapeaux : façade relevée, génoise
 if(releve<.5){mur=mix(platre(),mur,.08);ge=0.;ty=0.;}   // inventé : ni teinte ni ornement
 c=ty>9.5?pierre(vU,mur,f):enduit(vU,mur,sd,f);c=ge>.5?genoise(c,vH,vU.x,f):c*mix(.82,1.,smoothstep(.0,.6,vH));
 if(uVue>.01){vec3 s=mur*(.97+.05*smoothstep(0.,1.2,vU.y));if(ge>.5&&vH<.3)s=mix(s,lin(vec3(.80,.56,.43)),.75);c=mix(c,s,uVue);}
 #ifdef PLANCHE
 if(uMode>.5){c=texture2D(uPP,vT).rgb;releve=1.;}
 #endif
 if(uProv>.5){float g=dot(c,vec3(.3,.55,.15));vec3 lu=lin(vec3(.13,.42,.60)),re=lin(vec3(.80,.62,.34));c=mix(re,lu,releve)*(.35+1.1*sqrt(g));}
 diffuseColor.rgb=c;}`,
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
  if(vC.a>.5&&uMode<.5){vec2 s=length(n.xy)>.04?normalize(n.xy):vec2(0,1);float e=dot(vW.xy,vec2(-s.y,s.x)),l=dot(vW.xy,s),a=1.-smoothstep(.012,.05,fwidth(e)),b=1.-smoothstep(.02,.08,fwidth(l));c*=1.+a*(.15*cos(e*28.56)-.03)-b*.12*smoothstep(.82,1.,fract(l/.36));}}   // de près, le relief des tuiles
 else c*=.97+.06*vn(vW.xy*1.7);
 if(uVue>.01&&n.z>.3){vec3 q=lin(vC.rgb);if(vT.x+vT.y>.0002)q=mix(q,texture2D(uToits,vT,2.5).rgb,.55);c=mix(c,vC.a>.5?mix(q,lin(vec3(.86,.63,.50)),.46)*1.08:mix(q,lin(vec3(.80,.79,.77)),.6),uVue);}
 if(uProv>.5)c=lin(vec3(.62,.62,.60))*(.6+.6*dot(c,vec3(.33)));diffuseColor.rgb=c;${PHOTO}}`,
  );
  m.customProgramCacheKey = () => 'toit';
  return m;
}
/** herbe : la photo aérienne dit où et de quelle teinte, le grain est dessiné */
export const VERT = `
vec3 teinteHerbe(vec3 d,float gr){float g=dot(d,vec3(.3,.55,.15));vec3 t=lin(vec3(.455,.535,.29))*(.64+.72*gr);return mix(t,d/max(g,.02)*dot(t,vec3(.3,.55,.15)),.40)*clamp(.75+g*1.6,.75,1.2);}
`;
const TERRE =
  VERT +
  `
vec3 terre(vec2 p,vec2 uv,float gr,float f){
 vec3 d=texture2D(uOrthoD,uv).rgb,q=texture2D(uNature,uv).rgb,c=d;float b1=vn(p*2.3)-.5,b2=vn(p*9.)-.5;
 float herbe=smoothstep(.36,.60,q.r+.26*b1+.18*b2),enrobe=smoothstep(.44,.56,q.g+.05*b2),bois=smoothstep(.30,.62,q.b+.24*b1+.1*b2);
 if(uVue<.99){
  float pres=1.-smoothstep(.02,.12,f),n=vn(p*22.)*.5+vn(p*61.)*.5,l=vn(p*vec2(17.,23.))*.55+vn(p*vec2(39.,31.))*.45;
  c=d*(.92+.16*gr+.20*(n-.5)*pres);                                                                                       // sol clair : grain fin
  c=mix(c,d*(.90+.16*gr+.16*(n-.5)*pres),enrobe);
  c=mix(c,mix(d,lin(vec3(.40,.44,.27)),.45*vn(p*.8))*(.86+.62*(l-.5)*pres+.26*b1)*mix(vec3(1.),vec3(1.22,1.02,.80),step(.62,vn(p*13.))*pres*.6),bois);   // sous-bois : feuilles mortes
  float b=vn(p*vec2(46.,31.))*.55+vn(p*vec2(23.,57.))*.45,m=vn(p*5.5)*.6+vn(p*13.)*.4,tout=1.-smoothstep(.1,.5,f);pres=1.-smoothstep(.02,.10,f);
  c=mix(c,teinteHerbe(d,gr)*(.80+.36*mix(.5,m,tout))*(1.-pres*.50+pres*.62*b),herbe);
 }
 if(uVue>.01){
  vec3 s=mix(lin(vec3(.895,.87,.81)),d*1.25,.22);s=mix(s,lin(vec3(.70,.695,.685)),enrobe);s=mix(s,lin(vec3(.685,.75,.555)),bois);s=mix(s,lin(vec3(.745,.81,.59))*(.94+.12*gr),herbe);
  if(d.b>d.r*1.7)s=lin(vec3(.50,.77,.88));c=mix(c,s,uVue);
 }
 return c;}
float joints(vec2 q,vec2 t,vec2 a,vec2 b){float r=floor(q.y/t.y);vec2 g=abs(vec2(fract(q.x/t.x+.5*mod(r,2.))-.5,fract(q.y/t.y)-.5));return max(smoothstep(a.x,b.x,g.x),smoothstep(a.y,b.y,g.y));}
`;
export function sol(type) {
  const m = greffe(
    base({flatShading: type == 5, side: T.DoubleSide}),
    `varying vec3 vW;` + (type == 6 ? `attribute float aJ;varying float vJ;` : ''),
    `vW=(modelMatrix*vec4(position,1.)).xyz;` + (type == 6 ? 'vJ=aJ;' : ''),
    `varying vec3 vW;` + (type == 6 ? 'varying float vJ;' : '') + TERRE,
    `vec3 lueur=vec3(0);{vec2 p=vW.xy;vec2 uv=(p+220.)/440.;vec2 fw=fwidth(p);float f=max(fw.x,fw.y);vec3 c;float gr=vn(p*.35)*.5+vn(p*1.3)*.3+vn(p*4.)*.2;vec2 q=mat2(.978,.208,-.208,.978)*p;
 ${
   [
     // pavés de porphyre
     `float a=1.-smoothstep(.02,.09,f);float r=floor(q.y/.16);float x=q.x/.24+.5*mod(r,2.)+h1(r)*.4;vec2 k=vec2(floor(x),r);float h=h2(k);vec3 t=mix(vec3(.43,.395,.38),vec3(.56,.52,.49),h);t=mix(t,vec3(.55,.465,.40),step(.80,h2(k+7.)));t=mix(vec3(.50,.462,.44),t,a);vec2 g=abs(vec2(fract(x)-.5,fract(q.y/.16)-.5));float j=max(smoothstep(.445,.48,g.x),smoothstep(.41,.47,g.y));t=mix(t,vec3(.66,.62,.57),j*a*.8);c=lin(t*(.92+.16*gr));
 if(uVue>.01)c=mix(c,lin(vec3(.775,.735,.70))*(1.-.10*(1.-smoothstep(.015,.06,f))*joints(q,vec2(.24,.16),vec2(.44,.41),vec2(.48,.46))),uVue);`,
     // enrobé : nuances et marquages lus sur la photo aérienne
     `float n=vn(p*22.)*.5+vn(p*61.)*.5;c=texture2D(uOrthoD,uv).rgb*(.9+.16*gr+.16*(n-.5)*(1.-smoothstep(.02,.12,f)));c=mix(c,lin(vec3(.665,.66,.65)),uVue);{vec2 m=texture2D(uMarques,uv).rg;float l=clamp(f*7.,.06,.5),u=mix(.86+.2*vn(p*7.)*(1.-smoothstep(.03,.2,f)),1.,uVue);c=mix(c,lin(vec3(.92,.91,.89))*(.9+.14*gr+.14*uVue),smoothstep(.5-l,.5+l,m.r)*u);c=mix(c,lin(vec3(.90,.72,.26))*(.9+.14*gr),smoothstep(.5-l,.5+l,m.g)*u);}`,
     // trottoirs : dalles neuves, ou ce que montre la photo aérienne
     `float a=1.-smoothstep(.02,.1,f);float r=floor(q.y/.24);float x=q.x/.38+.5*mod(r,2.);float h=h2(vec2(floor(x),r));vec3 t=mix(vec3(.735,.715,.68),vec3(.80,.785,.755),mix(.5,h,a));float j=joints(q,vec2(.38,.24),vec2(.465,.45),vec2(.49,.485));t=lin(mix(t,vec3(.57,.555,.53),j*a*.75)*(.93+.12*gr));t=mix(t,lin(vec3(.925,.90,.855))*(1.-.09*a*j),uVue);float neuf=texture2D(uMarques,uv).b;c=t;if(neuf<.99)c=mix(terre(p,uv,gr,f),t,smoothstep(.4,.6,neuf));`,
     // place : terre battue
     `float n=vn(p*30.)*.6+vn(p*85.)*.4;c=mix(lin(vec3(.80,.735,.62)),texture2D(uOrthoD,uv).rgb*1.02,.72)*(.9+.16*gr+.2*(n-.5)*(1.-smoothstep(.01,.08,f)));c=mix(c,lin(vec3(.93,.86,.72)),uVue);`,
     `c=terre(p,uv,gr,f);`,
     // bordures
     `c=mix(lin(vec3(.74,.73,.71)*(.94+.1*gr)),lin(vec3(.87,.86,.835)),uVue);`,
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
