import * as THREE from 'three';
import { STAR_VERTEX, STAR_FRAGMENT, MILKYWAY_VERTEX, SKY_CUBE_FRAGMENT } from './shaders/SkyShaders.js';
import {starGeometry,STAR_DISTANCE_KM,updateStarViewport} from './StarGeometry.js';
import {TelescopicStars} from './TelescopicStars.js';
import {SKY_BACKGROUND} from './SkyBackground.js';
import {observerSkyContrast} from './ObserverSkyContrast.js';
import {EARTH_RADIUS_KM} from '../core/constants.js';

/**
 * FAR scene sky: 41 411 base stars plus a lazy telescopic XHIP supplement as Points with magnitude-driven size and
 * brightness and B-V colours, plus an offline Gaia faint-star cube on a BackSide sphere. Both live in a
 * Group whose quaternion is ctx.orbit.skyQuat (ECI -> LVLH).  setExposure(x) scales both.
 */

const MILKYWAY_RADIUS_KM = 1.4e6;

export class Sky {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.name = 'Sky';
    this.exposure = 1.0;                      // user / fx exposure (setExposure)
    this.adapt = 1.0;                         // automatic adaptation: the sky fades when the Sun is up (sunlit-Earth exposure)
    this.airContrast = 1;
    this._observerZenith = new THREE.Vector3();
    this.uExposure = { value: 1.0 };
    this.uPanoramaExposure = { value: 1.0 };
    this.uStarExposure = { value: 1.0 };this._instrumentView=false;
    this.uPanoramaWeight={value:1};
    this._panoramaNarrowWeight=1;
    this.uPixelRatio = { value: ctx.renderer.getPixelRatio() };
    this.uSizeScale = { value: 1.0 };

    this.starMaterial = new THREE.ShaderMaterial({
      name: 'Stars',
      uniforms: { uPixelRatio: this.uPixelRatio, uExposure: this.uStarExposure, uSizeScale: this.uSizeScale, uViewport:{value:new THREE.Vector4()},
        uEarthCenter: { value: new THREE.Vector3() } },
      // 'lite' draws the stars straight onto the canvas after the low-resolution far scene (see fx/Post.js)
      defines: ctx.quality?.lite ? { EARTH_OCCLUSION: 1 } : {},
      vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
    });
    this.starMaterial.onBeforeRender=updateStarViewport;
    this.stars = null;      // created in load()
    this.telescopic=new TelescopicStars({ctx,group:this.group,baseMaterial:this.starMaterial});

    this.milkyWayMaterial = new THREE.ShaderMaterial({
      name: 'MilkyWay',
      uniforms: { uSkyCube: { value: null }, uIntensity: { value: .35 * SKY_BACKGROUND.displayFluxScale }, uExposure: this.uPanoramaExposure, uPanoramaWeight:this.uPanoramaWeight,uEciToPanorama:{value:new THREE.Matrix3().set(...SKY_BACKGROUND.eciToPanorama)} },
      vertexShader: MILKYWAY_VERTEX, fragmentShader: SKY_CUBE_FRAGMENT, defines: ctx.quality?.lite ? { LITE: 1 } : {},
      side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
    });
    this.milkyWay = new THREE.Mesh(new THREE.SphereGeometry(MILKYWAY_RADIUS_KM, 48, 24), this.milkyWayMaterial);
    this.milkyWay.name = 'MilkyWay';
    this.milkyWay.renderOrder = -30;
    this.milkyWay.frustumCulled = false;
    this.milkyWay.visible = false;
    this.group.add(this.milkyWay);

    ctx.farScene.add(this.group);
    this.group.quaternion.copy(ctx.orbit.skyQuat);
    this._size = new THREE.Vector2();
  }

  async load() {
    const ctx = this.ctx;
    const cube=ctx.quality?.lite||ctx.quality?.preset==='low'?SKY_BACKGROUND.compactCube:SKY_BACKGROUND.cube;
    const [buf, tex] = await Promise.all([
      fetch(ctx.assetUrl('data/stars.bin')).then((r) => { if (!r.ok) throw new Error(`stars.bin HTTP ${r.status}`); return r.arrayBuffer(); }),
      new THREE.CubeTextureLoader().loadAsync(cube.faces.map(face=>ctx.assetUrl(cube.path+face))),
    ]);
    this._buildStars(buf);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.milkyWayMaterial.uniforms.uSkyCube.value = tex;
    this.milkyWayTexture = tex;
    this.milkyWay.visible = true;
  }

  /** stars.bin: little-endian uint32 N, then N x float32 [ra_deg, dec_deg, mag, bv]. */
  _buildStars(buf) {
    const {geometry:geo,count:n}=starGeometry(buf,this.ctx?.quality?.lite?6.3:Infinity);
    this.stars = new THREE.Points(geo, this.starMaterial);
    this.stars.name = 'Stars';
    this.stars.renderOrder = -20;
    this.stars.frustumCulled = false;
    this.starCount = n;
    this.group.add(this.stars);
  }

  /** Global brightness multiplier for stars and Milky Way (default 1); multiplied by the automatic day/night adaptation. */
  setExposure(x) { this.exposure = Math.max(0, x); this._applyExposure(); }

  /** The baffled detector does not share the astronaut's daylight adaptation. Point-source gain
   * is a display calibration, not a claim of photon collection or a resolved stellar surface. */
  setInstrumentView(enabled,fov=70) {
    this._instrumentView=!!enabled;
    this.telescopic.setView(enabled,fov,!!this.stars);
    // Do not remove the old field while its replacement is still loading or
    // retrying. Catalogue readiness/presentation blend owns the handoff; the
    // existing steady-state narrow-field suppression remains unchanged.
    const t=Math.max(0,Math.min(1,(fov-(enabled?4:.5))/(enabled?8:7.5)));this._panoramaNarrowWeight=t*t*(3-2*t);this._applyExposure();
  }
  _applyExposure() {
    const blend=this._instrumentView&&!this.ctx.quality?.lite?(this.telescopic.state==='ready'?this.telescopic.blend:0):1;
    this.uPanoramaWeight.value=1-(1-this._panoramaNarrowWeight)*blend;
    this.uExposure.value=this._instrumentView?1:this.exposure*this.adapt*this.airContrast;
    // Start the diffuse layer at zero radiance when its draw pass becomes visible.
    const t=Math.max(0,Math.min(1,(this.uExposure.value-.12)/.16));
    this.uPanoramaExposure.value=this.uExposure.value*t*t*(3-2*t);
    this.uStarExposure.value=this._instrumentView?8:this.uExposure.value;this._cull();
  }

  /** Skip the full-screen Milky Way pass (and the star points) when the exposure makes them invisible. */
  _cull() {
    const e = this.uExposure.value;
    // The sampled band's shader fades from zero at the matching draw threshold.
    if (this.milkyWay && this.milkyWayTexture) this.milkyWay.visible = e > 0.12 && this.uPanoramaWeight.value>.001;
    if (this.stars) this.stars.visible = this.uStarExposure.value > 1e-6;
    this.telescopic.setGain(this.uStarExposure.value);
  }

  update(dt, ctx) {
    const o = ctx.orbit;
    this.group.quaternion.copy(o.skyQuat);
    if (ctx.farCamera && o.earthCenterFar && o.sunDir) {
      const zenith = this._observerZenith.copy(ctx.farCamera.position).sub(o.earthCenterFar);
      const radius = zenith.length();
      this.airContrast = observerSkyContrast(radius - EARTH_RADIUS_KM, zenith.divideScalar(radius || 1).dot(o.sunDir));
    }
    // Day/night adaptation: with the Sun up the camera exposes for the sunlit Earth and only bright stars remain;
    // in eclipse the full sky (faint stars, Milky Way) comes out. Eased over a few seconds, instant on the first frame.
    const target = 1.0 - 0.7 * o.sunVisible * (0.5 + 0.5 * o.earthLit);
    if (this._first === undefined) { this._first = false; this.adapt = target; }
    else this.adapt += (target - this.adapt) * (1 - Math.exp(-Math.max(ctx.presentationDt ?? dt, 0) / 3.0));
    this.telescopic.update(ctx.presentationDt??dt);
    this._applyExposure();
    const r = ctx.renderer;
    this.uPixelRatio.value = r.getPixelRatio();
    if (ctx.quality?.lite) this.starMaterial.uniforms.uEarthCenter.value.copy(o.earthCenterFar).sub(ctx.farCamera.position);
    r.getSize(this._size);
    // keep the apparent star size similar across window sizes (reference: 900 px tall viewport)
    this.uSizeScale.value = Math.min(1.5, Math.max(0.75, this._size.y / 900));
  }

  dispose() {
    this.ctx.farScene.remove(this.group);
    this.stars?.geometry.dispose();
    this.telescopic.dispose();
    this.starMaterial.dispose();
    this.milkyWay.geometry.dispose();
    this.milkyWayMaterial.dispose();
    this.milkyWayTexture?.dispose();
  }
}
