// Copied from kv-art by web/tools/sync_userskin.mjs. Change it there, then run the script again.
// Offline renderer for one aircraft or weapon. Every frame is the mean of N passes; each pass moves the camera by a
// sub-pixel offset and takes one light direction from the sky, with its own shadow map. That gives edges without
// steps, soft shadows and ambient occlusion from the same loop.
export const LIGHT = { unit: {"n":192,"sunDir":[0.17400000000000002,1,0.20600000000000004],"sunCol":[2.6999999999999993,2.365999999999999,2.2219999999999995],"sunSize":0.05,"sunShare":0.4,"shadowSun":0.9996,"zenith":[0.45,0.48,0.5],"horizon":[0.68,0.73,0.77],"ground":[0.2,0.195,0.198],"fillDir":[-0.625,-0.9075,-0.94],"fillCol":[2.5,2.65,2.75],"exposure":0.5744,"shadow":0.85,"shadowCol":[0.02,0.02,0.02],"specOcc":0.95,"saturation":0.95,"contrast":1.02,"glass":0.9480000000000001,"spec":1.8075,"metal":2.5800000000000005,"grad":[0.2475,0,-0.28]}, weapon: {"sunDir":[-0.55,0.85,0.75],"sunCol":[2.6,2.55,2.45],"sunSize":0.12,"sunShare":0.35,"shadowSun":0.8,"zenith":[0.62,0.66,0.72],"horizon":[0.62,0.64,0.67],"ground":[0.22,0.22,0.23],"fillDir":[0.8,-0.15,0.35],"fillCol":[1,1.02,1.08],"grad":[0,0,0],"exposure":0.56,"shadow":0,"shadowCol":[0,0,0],"specOcc":0.9,"saturation":1.05,"contrast":1.08,"glass":1,"spec":1.6,"metal":2} };
/** Everything the page offered on `window` is on the returned object. gl: a WebGL2 context, SH: side of the shadow map. */
export function renderer(gl, SH = 4096) {
const api = {};
const need = n => gl.getExtension(n) || (() => { throw Error('missing ' + n); })();
need('EXT_color_buffer_float'); need('EXT_float_blend');
const s3 = need('WEBGL_compressed_texture_s3tc'), s3s = need('WEBGL_compressed_texture_s3tc_srgb');
const bp = gl.getExtension('EXT_texture_compression_bptc'), aniso = need('EXT_texture_filter_anisotropic');
const G = gl;

const shader = (t, s) => { const o = G.createShader(t); G.shaderSource(o, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n' + s); G.compileShader(o); if (!G.getShaderParameter(o, G.COMPILE_STATUS)) throw Error(G.getShaderInfoLog(o) + s); return o; };
function program(vs, fs) {
  const p = G.createProgram(); G.attachShader(p, shader(G.VERTEX_SHADER, vs)); G.attachShader(p, shader(G.FRAGMENT_SHADER, fs));
  ['aPos', 'aNorm', 'aUv'].forEach((n, i) => G.bindAttribLocation(p, i, n));
  G.linkProgram(p); if (!G.getProgramParameter(p, G.LINK_STATUS)) throw Error(G.getProgramInfoLog(p));
  const u = {}; for (let i = 0; i < G.getProgramParameter(p, G.ACTIVE_UNIFORMS); i++) { const n = G.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = G.getUniformLocation(p, n); }
  return { p, u };
}
const VS = 'layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNorm;layout(location=2) in vec2 aUv;uniform mat4 uVP;out vec3 vPos;out vec3 vNorm;out vec2 vUv;void main(){vPos=aPos;vNorm=aNorm;vUv=aUv;gl_Position=uVP*vec4(aPos,1.);}';
const depth = program(VS, 'in vec2 vUv;in vec3 vPos;in vec3 vNorm;uniform sampler2D tAlb;uniform float uCut;void main(){if(uCut>0.&&texture(tAlb,vUv).a<uCut)discard;}');
const mask = program(VS, 'in vec2 vUv;in vec3 vPos;in vec3 vNorm;uniform sampler2D tAlb;uniform float uCut;uniform vec4 uId;out vec4 o;void main(){if(uCut>0.&&texture(tAlb,vUv).a<uCut)discard;o=uId;}');
const ENV = [
  'uniform vec3 uSunDir,uSunCol,uZen,uHor,uGnd,uFillDir,uFillCol,uGrad;',
  // Smooth studio sky; r widens the horizon and the two soft lights.
  'vec3 sky(vec3 d,float r){float k=mix(.10,.85,r);float t=smoothstep(-k,k,d.y);vec3 up=mix(uHor,uZen,pow(clamp(d.y,0.,1.),mix(.55,.8,r)));vec3 c=mix(uGnd,up,t)*max(1.+dot(d,uGrad),.05);',
  'float e=mix(60.,2.,sqrt(r));c+=uFillCol*pow(max(dot(d,uFillDir),0.),e)*(e+1.)*.08;return c;}',
].join('');
const PBR = ENV + [
  'in vec3 vPos,vNorm;in vec2 vUv;',
  'uniform sampler2D tAlb,tNrm,tDet;uniform sampler2DShadow tSh;uniform mat4 uShVP;uniform vec3 uEye,uL,uLw;uniform vec4 uDiff;uniform float uCut,uHasN,uHasA,uSun,uGlass,uOpacity,uBias,uDetail,uGain,uBlend,uFilm,uGlassK,uTint,uSpecK,uMetalK;',
  'layout(location=0) out vec4 oD;layout(location=1) out vec4 oS;layout(location=2) out vec4 oV;',
  'float vis(vec3 p){vec4 s=uShVP*vec4(p,1.);vec3 q=s.xyz/s.w*.5+.5;if(any(lessThan(q.xy,vec2(0.)))||any(greaterThan(q.xy,vec2(1.))))return 1.;return texture(tSh,vec3(q.xy,q.z-uBias));}',
  'vec3 bump(vec3 n,vec3 m){vec3 e1=dFdx(vPos),e2=dFdy(vPos);vec2 a=dFdx(vUv),b=dFdy(vUv);vec3 p2=cross(e2,n),p1=cross(n,e1);vec3 T=p2*a.x+p1*b.x,B=p2*a.y+p1*b.y;float s=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-30));return normalize(mat3(T*s,B*s,n)*m);}',
  'vec3 envBrdf(vec3 f0,float r,float nv){vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04);vec4 q=r*c0+c1;float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y;vec2 ab=vec2(-1.04,1.04)*a+q.zw;return f0*ab.x+ab.y;}',
  'float ggx(float nh,float a){float d=nh*nh*(a*a-1.)+1.;return a*a/(3.14159*d*d);}',
  'float smithV(float nl,float nv,float a){float k=a*.5;return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k));}',
  'void main(){vec4 alb=uHasA>0.?texture(tAlb,vUv):vec4(1.);if(uCut>0.&&alb.a<uCut)discard;',
  'vec3 V=normalize(uEye-vPos);vec3 g=normalize(cross(dFdx(vPos),dFdy(vPos)));if(dot(g,V)<0.)g=-g;vec3 n=normalize(vNorm);if(dot(n,g)<0.)n=-n;',
  'float smooth_=.25,metal=0.;vec3 N=n;',
  'if(uHasN>0.){vec4 t=texture(tNrm,vUv);vec2 xy=t.ag*2.-1.;vec3 m=vec3(xy,sqrt(max(1.-dot(xy,xy),.0)));if(uDetail>0.){vec2 d=texture(tDet,vUv*uDetail).ag*2.-1.;m.xy+=d*.5;}N=bump(n,normalize(m));smooth_=t.r;metal=1.-(1.-t.b)*(1.-t.b);}',
  'if(dot(N,V)<.02)N=normalize(N+V*(.02-dot(N,V)));float nv=clamp(dot(N,V),.02,1.);',
  // Normal variance inside a pixel turns into roughness, which keeps thin highlights calm.
  'vec3 dn=fwidth(N);float rough=clamp(1.-smooth_,.08,1.);float a=rough*rough;a=sqrt(clamp(a*a+min(dot(dn,dn)*.25,.18),0.,1.));rough=sqrt(a);',
  'vec3 R=reflect(-V,N);float nl=dot(N,uL),gL=dot(g,uL);float sh=(nl>0.&&gL>0.)?vis(vPos+g*uBias*6.):0.;',
  'if(uTint>0.){vec3 t=uFilm>0.?pow(uDiff.rgb,vec3(.8))*.78:mix(vec3(1.),uDiff.rgb,clamp(uOpacity*uGlassK,0.,.96));float k=1.-dot(t,vec3(.333));oD=vec4(t,k);oS=vec4(t,k);oV=vec4(1.,1.,1.-k,k);return;}if(uGlass>0.){vec3 f0=vec3(.045);float fr=.045+.955*pow(1.-nv,5.);vec3 s=sky(R,.02)*fr;vec3 H=normalize(uSunDir+V);s+=uSunCol*.25*ggx(max(dot(N,H),0.),.05)*smithV(max(dot(N,uSunDir),0.),nv,.05)*fr*max(dot(N,uSunDir),0.)*.35;',
  'float al=clamp(fr*.55,0.,1.);oD=vec4(s*uSpecK,al);oS=vec4(0.,0.,0.,al);oV=vec4(al,al,al,al);return;}',
  'vec3 base=alb.rgb*uDiff.rgb*uGain;vec3 f0=mix(vec3(.04),base,metal);vec3 dif=base*(1.-metal);',
  'float NL=max(nl,0.);vec3 H=normalize(uL+V);float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);vec3 F=f0+(1.-f0)*pow(1.-vh,5.);',
  'vec3 d=dif/3.14159*uLw*NL*sh*(1.-F);vec3 s=vec3(0.);',
  'if(uSun>0.){s=uLw*NL*sh*F*ggx(nh,max(a,.03))*smithV(NL,nv,max(a,.03));s=min(s,vec3(12.));}',
  'vec3 es=sky(R,rough)*envBrdf(f0,rough,nv)*mix(uSpecK,uMetalK,metal);',
  'oD=vec4(d+s,1.);oS=vec4(es,1.);oV=vec4(uSun>0.?0.:sh*NL,uSun>0.?0.:NL,0.,1.);if(uBlend>0.){float k=alb.a;oD*=k;oS*=k;oV*=k;}}',
].join('\n');
const lit = program(VS, PBR);
const ground = program('layout(location=0) in vec3 aPos;uniform mat4 uVP;out vec3 vPos;void main(){vPos=aPos;gl_Position=uVP*vec4(aPos,1.);}',
  'in vec3 vPos;uniform sampler2DShadow tSh;uniform mat4 uShVP;uniform float uBias,uW;uniform vec4 uFade;layout(location=0) out vec4 oD;layout(location=1) out vec4 oS;layout(location=2) out vec4 oV;void main(){vec4 s=uShVP*vec4(vPos,1.);vec3 q=s.xyz/s.w*.5+.5;float v=1.;if(all(greaterThan(q.xy,vec2(0.)))&&all(lessThan(q.xy,vec2(1.))))v=texture(tSh,vec3(q.xy,q.z-uBias));float f=(1.-v)*uW;oD=vec4(0.);oS=vec4(0.);oV=vec4(0.,0.,f,0.);}');
const quad = 'out vec2 q;void main(){q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;gl_Position=vec4(q*2.-1.,0.,1.);}';
const copy = program(quad, 'in vec2 q;uniform sampler2D t0,t1,t2;layout(location=0) out vec4 a;layout(location=1) out vec4 b;layout(location=2) out vec4 c;void main(){ivec2 p=ivec2(gl_FragCoord.xy);a=texelFetch(t0,p,0);b=texelFetch(t1,p,0);c=texelFetch(t2,p,0);if(!(a.r>=0.&&a.g>=0.&&a.b>=0.)||any(isinf(a)))a=vec4(0.,0.,0.,a.a);if(!(b.r>=0.&&b.g>=0.&&b.b>=0.)||any(isinf(b)))b=vec4(0.,0.,0.,b.a);}');
const plain = program(quad, 'in vec2 q;uniform sampler2D t0;out vec4 o;void main(){o=texelFetch(t0,ivec2(gl_FragCoord.xy),0);}');
const resolve = program(quad, [
  'in vec2 q;uniform sampler2D t0,t1,t2;uniform float uN,uExp,uShadow,uSpecOcc,uSat,uContrast;uniform vec3 uShCol;out vec4 o;',
  'vec3 tone(vec3 x){x*=uExp;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}',
  'vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c));}',
  'void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(t0,p,0)/uN,b=texelFetch(t1,p,0)/uN,c=texelFetch(t2,p,0)/uN;',
  'float al=clamp(a.a,0.,1.);vec3 col=vec3(0.);if(al>0.001){float ao=c.g>1e-4?clamp(c.r/c.g,0.,1.):1.;float so=mix(1.,smoothstep(0.,.9,ao),uSpecOcc);col=tone((a.rgb+b.rgb*so)/al);col=srgb(col);float l=dot(col,vec3(.299,.587,.114));col=mix(vec3(l),col,uSat);col=clamp((col-.5)*uContrast+.5,0.,1.);}',
  'vec2 e=min(q,1.-q)*vec2(26.,18.);float s=clamp(c.b*uShadow,0.,uShadow)*(1.-al)*smoothstep(0.,1.,min(e.x,1.))*smoothstep(0.,1.,min(e.y,1.));float A=al+s;vec3 rgb=A>0.?(col*al+uShCol*s)/A:vec3(0.);o=vec4(rgb,A);}',
].join('\n'));

// ---- small matrix kit (column-major) ----
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
function view(eye, at, up) { const z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]; }
const ortho = (w, h, n, f) => [1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1];
/** cam: { yaw, pitch, fov (vertical, degrees), dist, at, ox, oy }. ox/oy shift the image in half-heights. */
function camera(cam, aspect, jx = 0, jy = 0) {
  if (cam.tilt) { const t = cam.tilt * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), k = camera({ ...cam, tilt: 0 }, aspect, jx, jy); return { eye: k.eye, vp: mul(k.vp, [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]) }; }
  const a = cam.yaw * Math.PI / 180, e = cam.pitch * Math.PI / 180, f = 1 / Math.tan(cam.fov * Math.PI / 360);
  const dir = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)], eye = cam.at.map((v, i) => v + dir[i] * cam.dist);
  const n = Math.max(cam.dist * .05, .05), F = cam.dist * 8;
  const P = [f / aspect, 0, 0, 0, 0, f, 0, 0, -(cam.ox / aspect + jx), -(cam.oy + jy), -(F + n) / (F - n), -1, 0, 0, -2 * F * n / (F - n), 0];
  return { eye, vp: mul(P, view(eye, cam.at, [0, 1, 0])) };
}

// ---- scene ----
let scene = null;
const FMT = { DXT1: [s3s.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT, s3.COMPRESSED_RGBA_S3TC_DXT1_EXT], DXT5: [s3s.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT, s3.COMPRESSED_RGBA_S3TC_DXT5_EXT] };
/** Packs hold one level that matters. Draw it once into an uncompressed texture, whose smaller levels the driver makes. */
function texture(t, bytes) {
  const m = t.mips[0], d = bytes.subarray(m.at, m.at + m.n), src = G.createTexture();
  G.bindTexture(G.TEXTURE_2D, src); G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MIN_FILTER, G.NEAREST); G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MAG_FILTER, G.NEAREST);
  if (FMT[t.fmt]) G.compressedTexImage2D(G.TEXTURE_2D, 0, FMT[t.fmt][t.srgb ? 0 : 1], m.w, m.h, 0, d);
  else if (t.fmt === 'BC7') G.compressedTexImage2D(G.TEXTURE_2D, 0, t.srgb ? bp.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT : bp.COMPRESSED_RGBA_BPTC_UNORM_EXT, m.w, m.h, 0, d);
  else G.texImage2D(G.TEXTURE_2D, 0, t.srgb ? G.SRGB8_ALPHA8 : G.RGBA8, m.w, m.h, 0, G.RGBA, G.UNSIGNED_BYTE, d);
  const x = G.createTexture(), fb = G.createFramebuffer(); G.bindTexture(G.TEXTURE_2D, x);
  G.texStorage2D(G.TEXTURE_2D, Math.floor(Math.log2(Math.max(m.w, m.h))) + 1, t.srgb ? G.SRGB8_ALPHA8 : G.RGBA8, m.w, m.h);
  G.bindFramebuffer(G.FRAMEBUFFER, fb); G.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, x, 0); G.viewport(0, 0, m.w, m.h); G.disable(G.BLEND); G.disable(G.DEPTH_TEST); G.disable(G.CULL_FACE);
  G.useProgram(plain.p); G.activeTexture(G.TEXTURE0); G.bindTexture(G.TEXTURE_2D, src); G.uniform1i(plain.u.t0, 0); G.drawArrays(G.TRIANGLES, 0, 3);
  G.bindFramebuffer(G.FRAMEBUFFER, null); G.deleteFramebuffer(fb); G.deleteTexture(src); G.bindTexture(G.TEXTURE_2D, x); G.generateMipmap(G.TEXTURE_2D);
  G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MIN_FILTER, G.LINEAR_MIPMAP_LINEAR); G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MAG_FILTER, G.LINEAR);
  G.texParameterf(G.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 16);
  return x;
}
function free() {
  if (!scene) return;
  scene.tex.forEach(t => G.deleteTexture(t)); scene.bufs.forEach(b => G.deleteBuffer(b)); G.deleteVertexArray(scene.vao); scene = null;
}
/** Header { tex, draws, vertices, indices, pos, norm, uv, index } followed by the bytes. */
api.load = (raw, keep) => {
  if (keep) scene = null; else free();
  const n = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))), body = raw.slice(4 + n);
  const vao = G.createVertexArray(), bufs = []; G.bindVertexArray(vao);
  [['pos', 3], ['norm', 3], ['uv', 2]].forEach(([k, c], i) => { const b = G.createBuffer(); bufs.push(b); G.bindBuffer(G.ARRAY_BUFFER, b); G.bufferData(G.ARRAY_BUFFER, new Float32Array(body.buffer, h[k], h.vertices * c), G.STATIC_DRAW); G.enableVertexAttribArray(i); G.vertexAttribPointer(i, c, G.FLOAT, false, 0, 0); });
  const ib = G.createBuffer(); bufs.push(ib); G.bindBuffer(G.ELEMENT_ARRAY_BUFFER, ib); G.bufferData(G.ELEMENT_ARRAY_BUFFER, new Uint32Array(body.buffer, h.index, h.indices), G.STATIC_DRAW); G.bindVertexArray(null);
  scene = { h, vao, bufs, tex: h.tex.map(t => texture(t, body)), pos: new Float32Array(body.buffer, h.pos, h.vertices * 3), normals: new Float32Array(body.buffer, h.norm, h.vertices * 3) };
  const e = G.getError(); if (e) throw Error('GL error ' + e);
  kept.push(scene); if (!keep) kept.length = 0;
  return { draws: h.draws.length, vertices: h.vertices };
};
const kept = [];
api.use = i => { scene = kept[i]; };
/** Lean the whole aircraft by a small angle about the wing axis and put its wheels back on the floor. */
api.lean = deg => {
  const S = scene, t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); let low = 1e9;
  for (let i = 0; i < S.pos.length; i += 3) for (const a of [S.pos, S.normals]) { const y = a[i + 1], z = a[i + 2]; a[i + 1] = c * y - s * z; a[i + 2] = s * y + c * z; }
  for (const [a, b] of S.h.wheels) for (let i = a; i < b; i++) low = Math.min(low, S.pos[i * 3 + 1]);
  if (low > 1e8) low = 0;
  for (let i = 1; i < S.pos.length; i += 3) S.pos[i] -= low;
  for (const d of S.h.draws) if (d.prop) { const f = (v, w) => [v[0], c * v[1] - s * v[2] - w, s * v[1] + c * v[2]]; d.prop = { ...d.prop, o: f(d.prop.o, low), a: f(d.prop.a, 0) }; }
  S.rest = null; [S.pos, S.normals].forEach((v, k) => { G.bindBuffer(G.ARRAY_BUFFER, S.bufs[k]); G.bufferSubData(G.ARRAY_BUFFER, 0, v); });
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < S.pos.length; i++) { const j = i % 3; if (S.pos[i] < b[j]) b[j] = S.pos[i]; if (S.pos[i] > b[j + 3]) b[j + 3] = S.pos[i]; } S.h.bbox = b;
  return { low, bbox: b };
};
const on = d => !d.off;
/** Turn the propellers to an angle in degrees. Engines on the same side of the centre turn alike. */
api.spin = degs => {
  const S = scene; S.rest ||= { pos: S.pos.slice(), norm: S.normals.slice() };
  for (const d of S.h.draws) if (d.prop) {
    const { o, a, set } = d.prop, t = degs[set] * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), n = norm(a);
    for (const [src, dst, org] of [[S.rest.pos, S.pos, o], [S.rest.norm, S.normals, [0, 0, 0]]]) for (let i = d.v0; i < d.v1; i++) {
      const p = [src[i * 3] - org[0], src[i * 3 + 1] - org[1], src[i * 3 + 2] - org[2]], k = dot(n, p) * (1 - c), x = cross(n, p);
      for (let j = 0; j < 3; j++) dst[i * 3 + j] = p[j] * c + x[j] * s + n[j] * k + org[j];
    }
    [S.pos, S.normals].forEach((v, k) => { G.bindBuffer(G.ARRAY_BUFFER, S.bufs[k]); G.bufferSubData(G.ARRAY_BUFFER, d.v0 * 12, v.subarray(d.v0 * 3, d.v1 * 3)); });
  }
};
api.hideProps = off => { scene.h.draws.forEach(d => { if (d.prop) d.off = off; }); };
api.toggle = off => { scene.h.draws.forEach((d, i) => { d.off = off.includes(d.group); }); };
function target(w, h, fmt, n, z) {
  const fb = G.createFramebuffer(); G.bindFramebuffer(G.FRAMEBUFFER, fb); const t = [];
  for (let i = 0; i < n; i++) { const x = G.createTexture(); G.bindTexture(G.TEXTURE_2D, x); G.texStorage2D(G.TEXTURE_2D, 1, fmt, w, h); G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MIN_FILTER, G.NEAREST); G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MAG_FILTER, G.NEAREST); G.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0 + i, G.TEXTURE_2D, x, 0); t.push(x); }
  if (z) { const r = G.createRenderbuffer(); G.bindRenderbuffer(G.RENDERBUFFER, r); G.renderbufferStorage(G.RENDERBUFFER, G.DEPTH_COMPONENT32F, w, h); G.framebufferRenderbuffer(G.FRAMEBUFFER, G.DEPTH_ATTACHMENT, G.RENDERBUFFER, r); }
  G.drawBuffers([...Array(n)].map((_, i) => G.COLOR_ATTACHMENT0 + i));
  if (G.checkFramebufferStatus(G.FRAMEBUFFER) !== G.FRAMEBUFFER_COMPLETE) throw Error('framebuffer');
  return { fb, t, w, h };
}
const shTex = G.createTexture(), shFb = G.createFramebuffer();
G.bindTexture(G.TEXTURE_2D, shTex); G.texStorage2D(G.TEXTURE_2D, 1, G.DEPTH_COMPONENT32F, SH, SH);
G.texParameteri(G.TEXTURE_2D, G.TEXTURE_COMPARE_MODE, G.COMPARE_REF_TO_TEXTURE); G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MIN_FILTER, G.LINEAR); G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MAG_FILTER, G.LINEAR);
G.bindFramebuffer(G.FRAMEBUFFER, shFb); G.framebufferTexture2D(G.FRAMEBUFFER, G.DEPTH_ATTACHMENT, G.TEXTURE_2D, shTex, 0); G.drawBuffers([G.NONE]);
const cache = new Map(), buf = (k, ...a) => { const key = k + a; if (!cache.has(key)) cache.set(key, target(...a)); return cache.get(key); };
const bind = (u, loc, x) => { G.activeTexture(G.TEXTURE0 + u); G.bindTexture(G.TEXTURE_2D, x); G.uniform1i(loc, u); };
const white = (() => { const x = G.createTexture(); G.bindTexture(G.TEXTURE_2D, x); G.texImage2D(G.TEXTURE_2D, 0, G.RGBA, 1, 1, 0, G.RGBA, G.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])); return x; })();
const drawAll = (list, set) => { for (const d of list) { set(d); G.drawElements(G.TRIANGLES, d.count, G.UNSIGNED_INT, d.first * 4); } };

/** Silhouette of the drawn groups at a small size, as 0/255 bytes, top row first. */
function silhouette(cam, w, h) {
  const t = buf('mask', w, h, G.RGBA8, 1, true), c = camera(cam, w / h);
  G.bindFramebuffer(G.FRAMEBUFFER, t.fb); G.viewport(0, 0, w, h); G.disable(G.BLEND); G.enable(G.DEPTH_TEST); G.depthMask(true); G.disable(G.CULL_FACE); G.clearColor(0, 0, 0, 0); G.clear(G.COLOR_BUFFER_BIT | G.DEPTH_BUFFER_BIT);
  G.useProgram(mask.p); G.uniformMatrix4fv(mask.u.uVP, false, c.vp); G.bindVertexArray(scene.vao); G.uniform4f(mask.u.uId, 1, 1, 1, 1);
  // Neighbouring solid draws need no state change between them.
  const runs = []; for (const d of scene.h.draws.filter(on)) { const cut = d.cut && d.alb >= 0 ? d.cut : 0, p = runs.at(-1); if (p && !cut && !p.cut && p.first + p.count === d.first) p.count += d.count; else runs.push({ first: d.first, count: d.count, cut, alb: d.alb }); }
  drawAll(runs, d => { G.uniform1f(mask.u.uCut, d.cut && d.alb >= 0 ? d.cut : 0); bind(0, mask.u.tAlb, d.alb >= 0 ? scene.tex[d.alb] : white); });
  const px = new Uint8Array(w * h * 4), out = new Uint8Array(w * h); G.readPixels(0, 0, w, h, G.RGBA, G.UNSIGNED_BYTE, px);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = px[((h - 1 - y) * w + x) * 4];
  return out;
}
/** Overlap with a reference: ref 1 = aircraft, 0 = outside, 255 = undecided. */
function overlap(m, ref) { let a = 0, o = 0; for (let i = 0; i < m.length; i++) { const r = ref[i]; if (r === 255) continue; const x = m[i] > 127; if (x && r) a++; if (x || r) o++; } return o ? a / o : 0; }
/** Move the camera until the silhouette covers the target. Coordinate search with shrinking steps. */
let goal = null;
api.target = ({ ref, w, h }) => { goal = { w, h, r: Uint8Array.from(atob(ref), c => c.charCodeAt(0)) }; };
const rate = cam => overlap(silhouette(cam, goal.w, goal.h), goal.r);
api.score = cam => rate(cam);
api.fit = ({ cam, free: keys, steps, rounds = 9, lean = 9 }) => {
  let best = { ...cam }, score = rate(best); const st = { ...steps };
  for (let k = 0; k < rounds; k++) {
    for (let again = 0; again < 4; again++) {
      const before = score;
      for (const key of keys) for (const s of [1, -1]) for (;;) {
        const t = { ...best, [key]: key === 'dist' || key === 'fov' ? best[key] * (1 + s * st[key]) : (best[key] || 0) + s * st[key] };
        if (key === 'fov') { t.dist = best.dist * Math.tan(best.fov * Math.PI / 360) / Math.tan(t.fov * Math.PI / 360); if (t.fov < 4 || t.fov > 70) break; }
        // Turning about the target alone moves the picture, so height and lean are tried with the picture held in place.
        if (key === 'tilt') { if (Math.abs(t.tilt) > lean) break; t.pitch = best.pitch + s * st[key]; }
        const v = rate(t); if (v > score + 1e-6) { score = v; best = t; } else break;
      }
      if (score - before < 2e-4) break;
    }
    for (const key in st) st[key] *= .5;
  }
  return { cam: best, score };
};
/** Largest framing that keeps every drawn vertex (and the shadow, if asked) inside the image with a margin. */
api.frame = ({ cam, aspect, margin = .02 }) => {
  const used = new Set(); const idx = scene.h.draws.filter(on);
  G.bindVertexArray(scene.vao); G.bindBuffer(G.ELEMENT_ARRAY_BUFFER, scene.bufs[3]);
  const boxes = c => { const m = camera(c, aspect).vp, p = scene.pos; let b = [1e9, 1e9, -1e9, -1e9]; for (const d of idx) for (let i = d.v0; i < d.v1; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], W = m[3] * x + m[7] * y + m[11] * z + m[15]; if (W <= 0) continue; const X = (m[0] * x + m[4] * y + m[8] * z + m[12]) / W, Y = (m[1] * x + m[5] * y + m[9] * z + m[13]) / W; b = [Math.min(b[0], X), Math.min(b[1], Y), Math.max(b[2], X), Math.max(b[3], Y)]; } return b; };
  void used; let c = { ...cam };
  for (let i = 0; i < 12; i++) { const b = boxes(c); c.ox -= (b[0] + b[2]) / 2 * aspect; c.oy -= (b[1] + b[3]) / 2; const s = Math.max(b[2] - b[0], b[3] - b[1]) / 2 / (1 - margin); c.dist *= s; c.ox = c.ox; }
  return c;
};

const radical = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const toWorld = (d, n) => { const t = norm(Math.abs(n[1]) < .99 ? cross([0, 1, 0], n) : [1, 0, 0]), b = cross(n, t); return [0, 1, 2].map(i => t[i] * d[0] + b[i] * d[1] + n[i] * d[2]); };
/** opt: { w, h, cam, n, ground (height or null), light }. Leaves RGBA pixels (top row first) for post(). */
api.render = async ({ w, h, cam, n = 192, groundY = null, light: L, pause = null }) => {
  const S = scene, draws = S.h.draws.filter(on), solid = draws.filter(d => !d.glass && !d.blend), glass = [...draws.filter(d => d.blend), ...draws.filter(d => d.glass)], aspect = w / h;
  const pass = buf('pass', w, h, G.RGBA16F, 3, true), sum = buf('sum', w, h, G.RGBA32F, 3, false);
  G.bindFramebuffer(G.FRAMEBUFFER, sum.fb); G.clearColor(0, 0, 0, 0); G.clear(G.COLOR_BUFFER_BIT);
  const b = S.h.bbox, c = [0, 1, 2].map(i => (b[i] + b[i + 3]) / 2), R = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 * 1.02;
  const sun = norm(L.sunDir), fill = norm(L.fillDir), nSun = Math.max(1, Math.round(n * L.sunShare)), nSky = n - nSun;
  const sky = d => { const t = Math.min(Math.max((d[1] + .1) / .2, 0), 1), s = t * t * (3 - 2 * t), k = Math.pow(Math.max(d[1], 0), .55), f = Math.pow(Math.max(dot(d, fill), 0), 8) * 9 * .08; const g = Math.max(1 + dot(d, L.grad || [0, 0, 0]), .05); return [0, 1, 2].map(i => ((1 - s) * L.ground[i] + s * (L.horizon[i] * (1 - k) + L.zenith[i] * k)) * g + L.fillCol[i] * f); };
  // Ground shadow weights: the sun's part and the sky's part of the light that reaches the floor.
  let gSky = 0; const dirs = [];
  for (let i = 0; i < nSky; i++) { const u = (i + .5) / nSky, v = radical(i, 2), y = 1 - 2 * u, r = Math.sqrt(1 - y * y), a = v * 2 * Math.PI, d = [r * Math.cos(a), y, r * Math.sin(a)], s = sky(d); dirs.push({ d, lw: s.map(x => x * 4 * Math.PI * n / nSky), sun: false }); if (y > 0) gSky += y; }
  for (let i = 0; i < nSun; i++) { const r = L.sunSize * Math.sqrt((i + .5) / nSun), a = i * 2.399963, d = norm(toWorld([r * Math.cos(a), r * Math.sin(a), 1], sun)); dirs.push({ d, lw: L.sunCol.map(x => x * Math.PI * n / nSun), sun: true }); }
  G.disable(G.CULL_FACE); G.enable(G.DEPTH_TEST); G.depthFunc(G.LEQUAL);
  let gvao = null, gb = null;
  if (groundY !== null) { gvao = G.createVertexArray(); gb = G.createBuffer(); G.bindVertexArray(gvao); G.bindBuffer(G.ARRAY_BUFFER, gb); const s = R * 12; G.bufferData(G.ARRAY_BUFFER, new Float32Array([-s, groundY, -s, s, groundY, -s, -s, groundY, s, s, groundY, s]), G.STATIC_DRAW); G.enableVertexAttribArray(0); G.vertexAttribPointer(0, 3, G.FLOAT, false, 0, 0); }
  let stop = false;
  for (const [i, { d, lw, sun: isSun }] of dirs.entries()) {
    if (pause && await pause(i, n) === false) { stop = true; break; }
    const eye = c.map((v, k) => v + d[k] * R * 2), up = Math.abs(d[1]) > .95 ? [1, 0, 0] : [0, 1, 0], sv = mul(ortho(R, R, R * .5, R * 3.5), view(eye, c, up));
    G.bindFramebuffer(G.FRAMEBUFFER, shFb); G.viewport(0, 0, SH, SH); G.depthMask(true); G.clear(G.DEPTH_BUFFER_BIT); G.disable(G.BLEND);
    G.useProgram(depth.p); G.uniformMatrix4fv(depth.u.uVP, false, sv); G.bindVertexArray(S.vao);
    drawAll(solid, x => { G.uniform1f(depth.u.uCut, x.cut && x.alb >= 0 ? x.cut : 0); bind(0, depth.u.tAlb, x.alb >= 0 ? S.tex[x.alb] : white); });
    // Tent filter over two pixels, so edges stay smooth without ringing.
    const tent = u => u < .5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u), jx = tent(radical(i + 1, 2)) * .85, jy = tent(radical(i + 1, 3)) * .85, cm = camera(cam, aspect, jx * 2 / w, jy * 2 / h);
    G.bindFramebuffer(G.FRAMEBUFFER, pass.fb); G.viewport(0, 0, w, h); G.clearColor(0, 0, 0, 0); G.clear(G.COLOR_BUFFER_BIT | G.DEPTH_BUFFER_BIT);
    if (gvao && d[1] > .02) {
      G.useProgram(ground.p); G.uniformMatrix4fv(ground.u.uVP, false, cm.vp); G.uniformMatrix4fv(ground.u.uShVP, false, sv); bind(3, ground.u.tSh, shTex); G.uniform1f(ground.u.uBias, 2e-4);
      G.uniform1f(ground.u.uW, isSun ? L.shadowSun * n / nSun : (1 - L.shadowSun) * d[1] / gSky * n); G.depthMask(false); G.bindVertexArray(gvao); G.drawArrays(G.TRIANGLE_STRIP, 0, 4); G.depthMask(true);
    }
    const u = lit.u; G.useProgram(lit.p); G.bindVertexArray(S.vao);
    G.uniformMatrix4fv(u.uVP, false, cm.vp); G.uniformMatrix4fv(u.uShVP, false, sv); G.uniform3fv(u.uEye, cm.eye); G.uniform3fv(u.uL, d); G.uniform3fv(u.uLw, lw); G.uniform1f(u.uSun, isSun ? 1 : 0); G.uniform1f(u.uBias, 1.6e-4);
    G.uniform3fv(u.uSunDir, sun); G.uniform3fv(u.uSunCol, L.sunCol); G.uniform3fv(u.uZen, L.zenith); G.uniform3fv(u.uHor, L.horizon); G.uniform3fv(u.uGnd, L.ground); G.uniform3fv(u.uFillDir, fill); G.uniform3fv(u.uFillCol, L.fillCol); G.uniform3fv(u.uGrad, L.grad || [0, 0, 0]); G.uniform1f(u.uGain, L.gain ?? 1); G.uniform1f(u.uSpecK, L.spec ?? 1); G.uniform1f(u.uMetalK, L.metal ?? 1); G.uniform1f(u.uTint, 0);
    bind(3, u.tSh, shTex);
    const set = x => { G.uniform1f(u.uCut, x.cut && x.alb >= 0 ? x.cut : 0); G.uniform1f(u.uHasA, x.alb >= 0 ? 1 : 0); G.uniform1f(u.uHasN, x.nrm >= 0 ? 1 : 0); G.uniform1f(u.uDetail, x.det >= 0 ? x.detScale : 0); G.uniform4fv(u.uDiff, x.diff); G.uniform1f(u.uGlass, x.glass ? 1 : 0); G.uniform1f(u.uOpacity, x.opacity ?? 1); G.uniform1f(u.uBlend, x.blend ? 1 : 0); G.uniform1f(u.uFilm, x.film || 0); G.uniform1f(u.uGlassK, L.glass ?? 1);
      bind(0, u.tAlb, x.alb >= 0 ? S.tex[x.alb] : white); bind(1, u.tNrm, x.nrm >= 0 ? S.tex[x.nrm] : white); bind(2, u.tDet, x.det >= 0 ? S.tex[x.det] : white); if (x.decal) { G.enable(G.POLYGON_OFFSET_FILL); G.polygonOffset(-2, -2); } else G.disable(G.POLYGON_OFFSET_FILL); };
    drawAll(solid, set); G.disable(G.POLYGON_OFFSET_FILL);
    if (glass.length) {
      // Panes first colour what is behind them, then add their reflections.
      const panes = glass.filter(d => d.glass), decals = glass.filter(d => !d.glass);
      G.enable(G.BLEND); G.depthMask(false); G.blendFunc(G.ONE, G.ONE_MINUS_SRC_ALPHA); drawAll(decals, set);
      G.enable(G.CULL_FACE); G.cullFace(G.FRONT); G.uniform1f(u.uTint, 1); G.blendFuncSeparate(G.ZERO, G.SRC_COLOR, G.ONE, G.ONE_MINUS_SRC_ALPHA); drawAll(panes, set);
      G.uniform1f(u.uTint, 0); G.blendFunc(G.ONE, G.ONE_MINUS_SRC_ALPHA); for (const f of [G.FRONT, G.BACK]) { G.cullFace(f); drawAll(panes, set); }
      G.disable(G.CULL_FACE); G.depthMask(true);
    }
    G.bindVertexArray(null); G.bindFramebuffer(G.FRAMEBUFFER, sum.fb); G.enable(G.BLEND); G.blendFunc(G.ONE, G.ONE); G.disable(G.DEPTH_TEST); G.useProgram(copy.p); pass.t.forEach((x, k) => bind(k, copy.u['t' + k], x)); G.drawArrays(G.TRIANGLES, 0, 3); G.disable(G.BLEND); G.enable(G.DEPTH_TEST);
  }
  if (gvao) { G.deleteVertexArray(gvao); G.deleteBuffer(gb); }
  if (stop) return false;
  const out = buf('out', w, h, G.RGBA8, 1, false); G.bindFramebuffer(G.FRAMEBUFFER, out.fb); G.viewport(0, 0, w, h); G.disable(G.DEPTH_TEST); G.useProgram(resolve.p); sum.t.forEach((x, k) => bind(k, resolve.u['t' + k], x));
  const u = resolve.u; G.uniform1f(u.uN, n); G.uniform1f(u.uExp, L.exposure); G.uniform1f(u.uShadow, L.shadow); G.uniform1f(u.uSpecOcc, L.specOcc); G.uniform1f(u.uSat, L.saturation ?? 1); G.uniform1f(u.uContrast, L.contrast ?? 1); G.uniform3fv(u.uShCol, L.shadowCol); G.drawArrays(G.TRIANGLES, 0, 3);
  const px = new Uint8Array(w * h * 4); G.readPixels(0, 0, w, h, G.RGBA, G.UNSIGNED_BYTE, px);
  const top = new Uint8Array(px.length); for (let y = 0; y < h; y++) top.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  api.pixels = top; const e = G.getError(); if (e) throw Error('GL error ' + e); return true;
};
api.info = () => { const e = G.getExtension('WEBGL_debug_renderer_info'); return G.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : G.RENDERER); };
Object.assign(api, { G, program, quad, texture, free, camera,
  dispose() { free(); for (const t of cache.values()) { t.t.forEach(x => G.deleteTexture(x)); G.deleteFramebuffer(t.fb); } cache.clear(); } });
Object.defineProperty(api, 'scene', { get: () => scene });
return api;
}
