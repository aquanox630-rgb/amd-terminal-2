/**
 * Lightweight SSAO pass (half resolution by default) for contact shadows.
 * Needs the beauty colour + a depth texture of the scene. Outputs colour * occlusion.
 */
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const depthVert = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const ssaoFrag = /* glsl */`
uniform sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uProjInv;
uniform vec2 uTexel;
uniform float uRadius;
uniform float uIntensity;
uniform float uNear;
uniform float uFar;
uniform float uCameraNear;
uniform float uCameraFar;
varying vec2 vUv;

float readDepth(vec2 uv) { return texture2D(tDepth, uv).x; }

vec3 viewPos(vec2 uv) {
  float d = readDepth(uv);
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 v = uProjInv * clip;
  return v.xyz / v.w;
}

void main() {
  float d = readDepth(vUv);
  if (d >= 0.9999) { gl_FragColor = vec4(1.0); return; }
  vec3 p = viewPos(vUv);
  // normal from depth derivatives
  vec3 px = viewPos(vUv + vec2(uTexel.x, 0.0)) - p;
  vec3 py = viewPos(vUv + vec2(0.0, uTexel.y)) - p;
  vec3 px2 = p - viewPos(vUv - vec2(uTexel.x, 0.0));
  vec3 py2 = p - viewPos(vUv - vec2(0.0, uTexel.y));
  vec3 dx = abs(px.z) < abs(px2.z) ? px : px2;
  vec3 dy = abs(py.z) < abs(py2.z) ? py : py2;
  vec3 n = normalize(cross(dx, dy));

  float radius = uRadius;
  float occ = 0.0;
  const int N = 12;
  float rot = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
  for (int i = 0; i < N; i++) {
    float fi = float(i);
    float a = fi * 2.39996 + rot;
    float r = sqrt((fi + 0.5) / float(N));
    vec3 dir = vec3(cos(a), sin(a), 0.0);
    // orient hemisphere along normal
    vec3 t = normalize(abs(n.z) < 0.99 ? cross(vec3(0.0, 0.0, 1.0), n) : cross(vec3(0.0, 1.0, 0.0), n));
    vec3 b = cross(n, t);
    vec3 h = normalize(t * dir.x + b * dir.y + n * (0.3 + 0.7 * r));
    vec3 sp = p + h * radius * (0.25 + 0.75 * r);
    vec4 clip = uProj * vec4(sp, 1.0);
    vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
    vec3 sceneP = viewPos(suv);
    float diff = sceneP.z - sp.z; // view z is negative; scene closer to camera => larger z
    float rangeCheck = smoothstep(0.0, 1.0, radius / max(abs(p.z - sceneP.z), 1e-4));
    occ += (diff > 0.02 * radius ? 1.0 : 0.0) * rangeCheck;
  }
  occ = 1.0 - (occ / float(N)) * uIntensity;
  gl_FragColor = vec4(vec3(occ), 1.0);
}
`;

const blurFrag = /* glsl */`
uniform sampler2D tAO;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  float s = texture2D(tAO, vUv).r * 0.227;
  s += (texture2D(tAO, vUv + uDir * 1.3846).r + texture2D(tAO, vUv - uDir * 1.3846).r) * 0.3162;
  s += (texture2D(tAO, vUv + uDir * 3.2308).r + texture2D(tAO, vUv - uDir * 3.2308).r) * 0.0702;
  gl_FragColor = vec4(vec3(s), 1.0);
}
`;

const compFrag = /* glsl */`
uniform sampler2D tDiffuse;
uniform sampler2D tAO;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  float ao = texture2D(tAO, vUv).r;
  gl_FragColor = vec4(c.rgb * ao, c.a);
}
`;

export class SSAOPass extends Pass {
  constructor(scene, camera, width, height, { scale = 0.5, radius = 0.6, intensity = 0.55 } = {}) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.scale = scale;
    this.needsSwap = true;

    this.depthTexture = new THREE.DepthTexture(width, height);
    this.depthTexture.type = THREE.UnsignedIntType;
    this.beauty = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType, depthTexture: this.depthTexture, samples: 0,
    });

    const aw = Math.max(1, Math.floor(width * scale)), ah = Math.max(1, Math.floor(height * scale));
    const opts = { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.aoTarget = new THREE.WebGLRenderTarget(aw, ah, opts);
    this.blurTarget = new THREE.WebGLRenderTarget(aw, ah, opts);

    this.ssaoMat = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: this.depthTexture },
        uProj: { value: camera.projectionMatrix },
        uProjInv: { value: camera.projectionMatrixInverse },
        uTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
        uRadius: { value: radius },
        uIntensity: { value: intensity },
      },
      vertexShader: depthVert, fragmentShader: ssaoFrag, depthTest: false, depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tAO: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: depthVert, fragmentShader: blurFrag, depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tAO: { value: null } },
      vertexShader: depthVert, fragmentShader: compFrag, depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(null);
    this._clear = new THREE.Color();
    this._size = new THREE.Vector2(aw, ah);
  }

  setSize(width, height) {
    this.beauty.setSize(width, height);
    const aw = Math.max(1, Math.floor(width * this.scale)), ah = Math.max(1, Math.floor(height * this.scale));
    this.aoTarget.setSize(aw, ah);
    this.blurTarget.setSize(aw, ah);
    this.ssaoMat.uniforms.uTexel.value.set(1 / width, 1 / height);
    this._size.set(aw, ah);
  }

  render(renderer, writeBuffer, readBuffer) {
    // 1. scene -> beauty + depth
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.beauty);
    renderer.render(this.scene, this.camera);

    // 2. SSAO at reduced resolution
    this.quad.material = this.ssaoMat;
    renderer.setRenderTarget(this.aoTarget);
    this.quad.render(renderer);

    // 3. separable blur
    this.quad.material = this.blurMat;
    this.blurMat.uniforms.tAO.value = this.aoTarget.texture;
    this.blurMat.uniforms.uDir.value.set(1 / this._size.x, 0);
    renderer.setRenderTarget(this.blurTarget);
    this.quad.render(renderer);
    this.blurMat.uniforms.tAO.value = this.blurTarget.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1 / this._size.y);
    renderer.setRenderTarget(this.aoTarget);
    this.quad.render(renderer);

    // 4. multiply
    this.quad.material = this.compMat;
    this.compMat.uniforms.tDiffuse.value = this.beauty.texture;
    this.compMat.uniforms.tAO.value = this.aoTarget.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
    renderer.setRenderTarget(prevTarget);
  }

  dispose() {
    this.beauty.dispose(); this.aoTarget.dispose(); this.blurTarget.dispose();
    this.depthTexture.dispose();
    this.ssaoMat.dispose(); this.blurMat.dispose(); this.compMat.dispose();
    this.quad.dispose();
  }
}
