import * as THREE from 'three';
import { SphereGeometry as ExactSphereGeometry } from 'three-original';
import { HorizonCull } from './HorizonCull.js';
import { EARTH_RADIUS_KM } from '../core/constants.js';
import { SPHERE_VERTEX, groundFragment, CLOUD_FRAGMENT, SHELL_FRAGMENT } from './shaders/EarthShaders.js';
import { AURORA_FRAGMENT } from './shaders/AuroraShaders.js';
import { QUAD_VERTEX, SUN_DISC_FRAGMENT, SUN_CORONA_FRAGMENT, MOON_VERTEX, MOON_FRAGMENT } from './shaders/SunMoonShaders.js';
import { loadSeasonalDay, createNoiseTexture, imageChannel, BASE_MONTH } from './EarthTextures.js';
import { TileWindow, loadTileManifest } from './TileWindow.js';
import { raySurfaceFootprint, surfaceTileId } from './ObservationFootprint.js';
import { Weather, latLonToObj } from './Weather.js';
import { bodyRotation, ttFromUtcDays } from '../core/Ephemeris.js';
import {buildOzoneColumnLut,OZONE_LUT} from './OzoneProfile.js';
import {ATMOSPHERE_LUT} from './AtmosphereLuts.js';
import {CloudShadowCache} from './CloudShadowCache.js';
import {CLOUD_PROXY_RADIUS_KM, ATMO_PROXY_RADIUS_KM, GROUND_PROXY_RADIUS_KM, AURORA_SHELL_KM} from './EarthLayers.js';
import {projectGroundFragment} from './shaders/GroundProjection.js';
import {EarthSurface} from './EarthSurface.js';

/**
 * FAR scene (kilometres): the Earth (ground / clouds / aurora / atmosphere shells with custom GLSL),
 * the Sun (HDR disc + corona, occluded by the Earth through depth) and the Moon.
 * Orientation comes from ctx.orbit every frame; the Earth centre is ctx.orbit.earthCenterFar.
 *
 * Surface: Blue Marble NG monthly imagery blended for the sim date (EarthTextures), NSIDC sea ice, water fraction
 * with rivers and lakes, bathymetry, terrain relief (slopes + horizon shadows), Cox-Munk glint, Black Marble city
 * lights; 500 m day / night imagery and 1 km relief streamed around the observer or actual optical footprint
 * (TileWindow). Weather (Weather + WeatherChunk): advected and
 * evolving cloud cover, tropical cyclones, thunderstorm cells with lightning, cloud shadows. Night: city lights
 * diffused by clouds, moonlit clouds and moon glint, aurora ovals, airglow.
 */

const SUN_DISTANCE_KM = 1.0e6;
const SUN_ANGULAR_RADIUS = (0.53 / 2) * Math.PI / 180;
const MOON_RADIUS_KM = 1737.4;
/** 'lite' only: rigid cloud drift relative to the surface (rad/s); the GPU presets advect the clouds per latitude. */
const CLOUD_DRIFT_RATE = 1.0e-6;
/** Full-Moon radiance on a white Lambert surface, in the scene's HDR units (a night-adapted camera, not the physical 1/400000 of sunlight). */
const MOON_LIGHT_MAX = 0.05;
/** GPU presets: slow eastward drift of the cloud map (rad/s, ~6 m/s at the equator); the weather evolves in the shaders. */
const CLOUD_MAP_DRIFT = 1.0e-6;
/** Geomagnetic north pole (IGRF-13, 2025). */
const DIPOLE_LAT = 80.8, DIPOLE_LON = -72.7;
const TILE_UPDATE_ORDER = ['relief', 'day', 'night'];

/** Ray-march sample counts per quality preset: [atmosphere shell, ground aerial perspective, clouds]. */
const SAMPLES = { ultra: [48, 24, 16], high: [40, 20, 12], medium: [32, 16, 10], low: [24, 12, 8], lite: [24, 12, 8] };

/**
 * Feature set per preset. day: 'delta' = 8K base + seasonal 4K difference, 'blend' = two 4K months, 'nearest' = one
 * month file. relief = global relief texture size (GPU presets; 'lite' uses the old normal map); tiles = toroidal
 * window sizes (in 5-degree tiles) of the 500 m day / night and 1 km relief layers (0 = off); shadows = terrain
 * horizon shadows. detail = cloud texture octaves; cyc / cells / flashes = uniform array sizes; arcs / auroraSamples
 * = aurora.
 */
const FEATURES = {
  ultra:  { day: 'delta', clouds: 8192, night: 8192, water: 8192, relief: 8192, tiles: { day: 5, night: 5, relief: 8 }, shadows: true, detail: 3, cyc: 6, cells: 24, flashes: 8, arcs: 3, auroraSamples: 6 },
  high:   { day: 'delta', clouds: 8192, night: 8192, water: 8192, relief: 2048, tiles: { day: 4, night: 3, relief: 5 }, shadows: true, detail: 2, cyc: 6, cells: 20, flashes: 8, arcs: 2, auroraSamples: 4 },
  medium: { day: 'blend', clouds: 4096, night: 4096, water: 4096, relief: 2048, tiles: { day: 0, night: 0, relief: 0 }, shadows: true, detail: 1, cyc: 5, cells: 16, flashes: 6, arcs: 2, auroraSamples: 3 },
  low:    { day: 'blend', clouds: 4096, night: 4096, water: 4096, relief: 2048, tiles: { day: 0, night: 0, relief: 0 }, shadows: false, detail: 0, cyc: 5, cells: 12, flashes: 4, arcs: 1, auroraSamples: 2 },
  lite:   { day: 'nearest', clouds: 4096, night: 4096, water: 4096, normal: 2048, tiles: { day: 0, night: 0, relief: 0 }, shadows: false, detail: 0, cyc: 0, cells: 0, flashes: 0, arcs: 0, auroraSamples: 0 },
};

const _qInv = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _camKm = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _moonQ = new THREE.Quaternion();
const _opticalOrigin = new THREE.Vector3(), _opticalDirection = new THREE.Vector3();
const MESH_TO_BODY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

export class Earth {
  constructor(ctx) {
    this.ctx = ctx;
    const o = ctx.orbit;
    const preset = ctx.quality.preset;
    const lite = !!ctx.quality.lite;
    const [nShell, nGround, nCloud] = SAMPLES[preset] || SAMPLES.high;
    const maxTex = ctx.renderer.capabilities.maxTextureSize || 4096;
    const f = { ...(FEATURES[lite ? 'lite' : preset] || FEATURES.high) };
    if (maxTex < 8192) {      // 8K textures and the 8K bake need the GPU's support
      f.clouds = Math.min(f.clouds, 4096); f.night = Math.min(f.night, 4096); f.water = Math.min(f.water, 4096);
      if (f.day === 'delta') f.day = 'blend';
      if (f.relief) f.relief = 2048;
      f.tiles = { day: 0, night: 0, relief: 0 };
    }
    this.features = f;
    this.lite = lite;
    this.group = new THREE.Group();
    this.group.name = 'Earth';
    this.cloudAngle = 0;

    // Shared per-frame uniforms (the same uniform objects are referenced by several materials).
    this.uSunDir = { value: new THREE.Vector3().copy(o.sunDir) };
    this.uSunDirObj = { value: new THREE.Vector3() };
    this.uSunColor = { value: new THREE.Color(1, 1, 1) };
    this.uSunDiscColor = { value: new THREE.Color(1, 1, 1) };
    this.uMoonSunDir = { value: new THREE.Vector3() };
    this.uEarthCenter = { value: new THREE.Vector3().copy(o.earthCenterFar) };
    this.uCloudAngle = { value: 0 };
    this.uSunIntensity = { value: 1.45 };     // white Lambert surface in full sun -> ~1.45 (HDR, before bloom/ACES)
    this.uMultiScatter = { value: 0.6 };     // crude compensation for missing multiple scattering
    this.uLimbBoost = { value: 1 };          // compatibility uniform; eye adaptation belongs to Post, not the planet
    const column=buildOzoneColumnLut(),halfColumn=new Uint16Array(column.length);
    for(let i=0;i<column.length;i++)halfColumn[i]=THREE.DataUtils.toHalfFloat(column[i]);
    this.ozoneLut=new THREE.DataTexture(halfColumn,OZONE_LUT.width,OZONE_LUT.height,THREE.RedFormat,THREE.HalfFloatType);
    this.ozoneLut.name='Triangular stratospheric ozone column (km)';
    this.ozoneLut.minFilter=this.ozoneLut.magFilter=THREE.LinearFilter;
    this.ozoneLut.generateMipmaps=false;this.ozoneLut.needsUpdate=true;
    this.tOzoneColumn={value:this.ozoneLut};
    this._atmosphereCameraRelative=new THREE.Vector3();
    this.atmosphereUniforms={tAtmosphereColumns:{value:null},tAtmosphereMultiple:{value:null},uAtmosphereRayViewport:{value:new THREE.Vector4()},uAtmosphereRayProjectionInverse:{value:new THREE.Matrix4()},uAtmosphereRayToWorld:{value:new THREE.Matrix3()},uAtmosphereCameraRadial:{value:new THREE.Vector3()},uAtmosphereCameraHeight:{value:410}};
    this.updateAtmosphereRay=(renderer,_scene,camera)=>{
      renderer.getCurrentViewport(this.atmosphereUniforms.uAtmosphereRayViewport.value);
      this.atmosphereUniforms.uAtmosphereRayProjectionInverse.value.copy(camera.projectionMatrixInverse);
      this.atmosphereUniforms.uAtmosphereRayToWorld.value.setFromMatrix4(camera.matrixWorld);
      this._atmosphereCameraRelative.setFromMatrixPosition(camera.matrixWorld).sub(this.uEarthCenter.value);
      this.atmosphereUniforms.uAtmosphereCameraHeight.value=this._atmosphereCameraRelative.length()-EARTH_RADIUS_KM;
      this.atmosphereUniforms.uAtmosphereCameraRadial.value.copy(this._atmosphereCameraRelative).normalize();
    };
    this.uMoonDir = { value: new THREE.Vector3().copy(o.moonDir) };
    this.uMoonLight = { value: 0 };          // moonlight radiance on a white surface (night-adapted HDR scale), from the lunar phase
    this.uNightIntensity = { value: 1.4 };
    // weather
    this.weather = lite ? null : new Weather({ maxCyclones: f.cyc, maxCells: f.cells, maxFlashes: f.flashes });
    this.tNoise = { value: null };
    this.tAux = { value: null };
    this.tClouds = { value: null };
    this.uFlow = { value: new THREE.Vector4() };
    this.uEarthInv = { value: new THREE.Matrix3() };
    this.uWx = { value: new THREE.Vector4(0.22, 1.0, 1.0, 0) };   // growth/decay, detail erosion, tropical cumulus
    this.uCloudExtinction={value:.65}; // km^-1 at unit authored density; authored, not measured optical thickness
    this.uCyc = { value: this.weather ? this.weather.uCyc : [] };
    this.uCell = { value: this.weather ? this.weather.uCell : [] };
    this.uFlash = { value: this.weather ? this.weather.uFlash : [] };
    // streamed tile windows (filled in load() once the manifest is known)
    const tAniso = Math.min(16, ctx.renderer.capabilities.getMaxAnisotropy());
    const mk = (name, n, tilePx, srgb, oneChannel) => (n > 0 && !lite
      ? new TileWindow(ctx.renderer, (p) => ctx.assetUrl(p), { name, n, tilePx, srgb, oneChannel, anisotropy: tAniso, lead: n * 1.2 })
      : null);
    this.tiles = { day: mk('day', f.tiles.day, 1200, true, false), night: mk('night', f.tiles.night, 1200, false, true), relief: mk('relief', f.tiles.relief, 600, false, false) };
    this._prevSub = { lat: o.subLatDeg, lon: o.subLonDeg, dLat: 0, dLon: 1 };
    // A telescope can look thousands of kilometres away from the observer's sub-point. Reuse the
    // existing bounded tile windows for its actual boresight rather than allocating a second atlas.
    this._observationRay = { enabled: false, originEci: new THREE.Vector3(), directionEci: new THREE.Vector3() };
    this.surfaceFocus = { mode: 'observer', hit: false, lat: o.subLatDeg, lon: o.subLonDeg, rangeKm: 0,
      tileId: -1, withinCoverage: false, dayAvailable: false, dayLoaded: false, nightAvailable: false,
      nightLoaded: false, detailFade: 0, resolutionMeters: null };

    const weatherDefines = { MAX_CYC: Math.max(1, f.cyc), MAX_CELLS: Math.max(1, f.cells), DETAIL: f.detail, CLOUD_SHADOW_STEPS: preset === 'ultra' ? 6 : 4, CLOUD_TEX_W: f.clouds.toFixed(1) };
    const weatherUniforms = {
      tClouds: this.tClouds, tNoise: this.tNoise, tAux: this.tAux, uFlow: this.uFlow, uWx: this.uWx,
      uSunObj: this.uSunDirObj, uCyc: this.uCyc, uCell: this.uCell, uCloudExtinction:this.uCloudExtinction,
    };
    this.cloudShadowCache=lite?null:new CloudShadowCache(ctx,weatherDefines,weatherUniforms);

    // --- Ground ---
    const groundDefines = lite ? { SAMPLES: nGround, MODE: 0,ATMOSPHERE_COLUMN_LUT:1,ATMOSPHERE_CAMERA_RAYS:1 } : { SAMPLES: nGround, MODE: 0,ATMOSPHERE_COLUMN_LUT:1,ATMOSPHERE_CAMERA_RAYS:1, ...weatherDefines };
    const tileUniforms = {};
    if (this.tiles.day) { groundDefines.TILE_DAY = 1; tileUniforms.tDayT = this.tiles.day.uTex; tileUniforms.uDayT = this.tiles.day.uWin; }
    if (this.tiles.night) { groundDefines.TILE_NIGHT = 1; tileUniforms.tNightT = this.tiles.night.uTex; tileUniforms.uNightT = this.tiles.night.uWin; }
    if (this.tiles.relief) { groundDefines.TILE_RELIEF = 1; tileUniforms.tReliefT = this.tiles.relief.uTex; tileUniforms.uReliefT = this.tiles.relief.uWin; }
    this.groundMaterial = new THREE.ShaderMaterial({
      name: 'EarthGround',
      defines: groundDefines,
      uniforms: {
        tDay: { value: null }, tNight: { value: null }, tWater: { value: null }, tNormal: { value: null }, tRelief: { value: null },
        uSunDir: this.uSunDir, uSunDirObj: this.uSunDirObj, uSunColor: this.uSunColor, uEarthCenter: this.uEarthCenter,
        uSunIntensity: this.uSunIntensity, uCloudAngle: this.uCloudAngle, uMultiScatter: this.uMultiScatter, tOzoneColumn:this.tOzoneColumn,
        uMoonDir: this.uMoonDir, uMoonLight: this.uMoonLight, uNightIntensity: this.uNightIntensity,
        uGlint: { value: 1.0 }, uNormalStrength: { value: 0.5 },
        // relief: slope exaggeration of the global (5 / 20 km) and the 1 km tile relief, terrain shadows on/off
        uRelief: { value: new THREE.Vector3(1.0, 1.0, f.shadows ? 1 : 0) },
        ...(lite ? { tClouds: this.tClouds } : weatherUniforms),
        ...tileUniforms,
        ...this.cloudShadowCache?.uniforms,
        uGroundInv: this.uEarthInv, uGroundProjection:{value:new THREE.Matrix4()},
        uSurfaceBounds:{value:new THREE.Vector4()},uSurfaceActive:{value:0},
      },
      vertexShader: SPHERE_VERTEX, fragmentShader: projectGroundFragment(groundFragment(lite),'globe'), toneMapped: false,side:THREE.BackSide,
    });
    Object.assign(this.groundMaterial.uniforms,this.atmosphereUniforms);
    this.groundMaterial.onBeforeRender=(renderer,scene,camera)=>{this.updateAtmosphereRay(renderer,scene,camera);this.groundMaterial.uniforms.uGroundProjection.value.copy(camera.projectionMatrix);};
    // tessellation per preset: only the cap above the horizon is drawn (HorizonCull), so a finer globe is cheap
    const seg = { ultra: [512, 256, 384, 192], high: [384, 192, 288, 144] }[preset] || [256, 128, 192, 96];
    this.earth = new THREE.Mesh(new ExactSphereGeometry(GROUND_PROXY_RADIUS_KM, 64, 32), this.groundMaterial);
    this.earth.name = 'EarthGround';
    this.earth.position.copy(o.earthCenterFar);
    this.earth.visible = false;                 // until textures are loaded (the placeholder is shown meanwhile)
    this.group.add(this.earth);
    this.earthCull = null;this.earth.frustumCulled=false;
    this.surface=new EarthSurface(ctx,this);

    // Placeholder while loading (plain dark-blue sphere, removed in load()).
    this.placeholder = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS_KM, 64, 32), new THREE.MeshBasicMaterial({ color: 0x0a1a33 }));
    this.placeholder.position.copy(o.earthCenterFar);
    this.group.add(this.placeholder);

    // --- Clouds (GPU presets; 'lite' composites them in the ground shader) ---
    this.cloudMaterial = null; this.clouds = null; this.cloudCull = null;
    if (!lite) {
      this.cloudMaterial = new THREE.ShaderMaterial({
        name: 'EarthClouds',
        defines: { SAMPLES: nCloud, CLOUD_STEPS: ({ ultra: 10, high: 6, medium: 4, low: 3 }[preset] || 4), MODE: 0,ATMOSPHERE_COLUMN_LUT:1,ATMOSPHERE_CAMERA_RAYS:1, MAX_FLASH: Math.max(1, f.flashes), ...weatherDefines },
        uniforms: {
          ...weatherUniforms, tNight: { value: null }, uFlash: this.uFlash, uEarthInv: this.uEarthInv, tOzoneColumn:this.tOzoneColumn,
          uSunDir: this.uSunDir, uSunColor: this.uSunColor, uEarthCenter: this.uEarthCenter,
          uSunIntensity: this.uSunIntensity, uMultiScatter: this.uMultiScatter, uCloudGain: { value: 1.15 }, uBump: { value: 1.6 }, uCloudVolume: { value: 1 },
          uMoonDir: this.uMoonDir, uMoonLight: this.uMoonLight, uNightIntensity: this.uNightIntensity,
          uRayProjection: {value: new THREE.Matrix4()}, uRayNear: {value: .01},
        },
        vertexShader: SPHERE_VERTEX, fragmentShader: CLOUD_FRAGMENT,
        transparent: true, depthWrite: false, depthTest: true, toneMapped: false, side: THREE.BackSide,
      });
      Object.assign(this.cloudMaterial.uniforms,this.atmosphereUniforms);
      this.cloudMaterial.onBeforeRender = (_renderer, _scene, camera) => {
        this.updateAtmosphereRay(_renderer,_scene,camera);
        this.cloudMaterial.uniforms.uRayProjection.value.copy(camera.projectionMatrix);
        this.cloudMaterial.uniforms.uRayNear.value = camera.near;
      };
      this.clouds = new THREE.Mesh(new THREE.SphereGeometry(CLOUD_PROXY_RADIUS_KM, seg[2], seg[3]), this.cloudMaterial);
      this.clouds.name = 'EarthClouds';
      this.clouds.position.copy(o.earthCenterFar);
      this.clouds.renderOrder = 10;
      this.clouds.visible = false;
      this.group.add(this.clouds);
      // Back faces supply a ray even while the observer crosses the near proxy. Analytic field clips it.
      this.clouds.frustumCulled = false;
    }

    // --- Aurora (GPU presets): analytic curtains evaluated on a proxy shell above the layer ---
    this.aurora = null;
    if (f.arcs > 0) {
      this.uCamObj = { value: new THREE.Vector3() };
      this.uDipole = { value: latLonToObj(DIPOLE_LAT, DIPOLE_LON, new THREE.Vector3()) };
      this.auroraMaterial = new THREE.ShaderMaterial({
        name: 'EarthAurora',
        defines: { ARCS: f.arcs, AURORA_SAMPLES: f.auroraSamples, SAMPLES: 1, MODE: 0 },
        uniforms: {
          tNoise: this.tNoise, uCamObj: this.uCamObj, uSunObj: this.uSunDirObj, uDipole: this.uDipole,
          uAurora: { value: this.weather.uAurora }, uAuroraGain: { value: 0.0065 },
        },
        vertexShader: SPHERE_VERTEX, fragmentShader: AURORA_FRAGMENT,
        transparent: true, depthWrite: false, depthTest: true, toneMapped: false, blending: THREE.AdditiveBlending,
      });
      const aSeg = [192, 96];
      this.aurora = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS_KM + AURORA_SHELL_KM, aSeg[0], aSeg[1]), this.auroraMaterial);
      this.aurora.name = 'EarthAurora';
      this.aurora.position.copy(o.earthCenterFar);
      this.aurora.renderOrder = 15;
      this.aurora.visible = false;
      this.group.add(this.aurora);
      this.auroraCull = new HorizonCull(this.aurora, aSeg[0], aSeg[1]);
    }

    // --- Atmosphere shell (limb) ---
    this.shellMaterial = new THREE.ShaderMaterial({
      name: 'EarthAtmosphere',
      defines: { SAMPLES: nShell, MODE: 1,ATMOSPHERE_COLUMN_LUT:1,ATMOSPHERE_CAMERA_RAYS:1 },
      uniforms: {
        uSunDir: this.uSunDir, uSunColor: this.uSunColor, uEarthCenter: this.uEarthCenter,
        uSunIntensity: this.uSunIntensity, uMultiScatter: this.uMultiScatter, uAirglow: { value: 0.022 }, uLimbBoost: this.uLimbBoost, tOzoneColumn:this.tOzoneColumn,
      },
      vertexShader: SPHERE_VERTEX, fragmentShader: SHELL_FRAGMENT,
      side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    // A slightly oversized proxy covers the analytic ray/sphere limb. The shader clips it exactly,
    // so the atmosphere has a smooth contour without a dense globe or a faceted low-quality edge.
    this.atmosphere = new THREE.Mesh(new ExactSphereGeometry(ATMO_PROXY_RADIUS_KM, 64, 32), this.shellMaterial);
    Object.assign(this.shellMaterial.uniforms,this.atmosphereUniforms);this.shellMaterial.onBeforeRender=this.updateAtmosphereRay;
    this.atmosphere.name = 'EarthAtmosphere';
    this.atmosphere.position.copy(o.earthCenterFar);
    this.atmosphere.renderOrder = 20;
    this.group.add(this.atmosphere);

    // --- Sun: disc + corona quads at 1e6 km, always facing the camera ---
    const sunRadius = SUN_DISTANCE_KM * Math.tan(SUN_ANGULAR_RADIUS);
    this.sunRadiusKm = sunRadius;
    const discHalf = sunRadius * 1.08, coronaHalf = sunRadius * 9.0;
    this.sunDiscMaterial = new THREE.ShaderMaterial({
      name: 'SunDisc',
      uniforms: { uColor: this.uSunDiscColor, uIntensity: { value: 28.0 }, uDisc: { value: sunRadius / discHalf } },
      vertexShader: QUAD_VERTEX, fragmentShader: SUN_DISC_FRAGMENT,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
    });
    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(discHalf * 2, discHalf * 2), this.sunDiscMaterial);
    this.sun.name = 'SunDisc';
    this.sun.renderOrder = -11;
    this.sun.frustumCulled = false;
    this.coronaMaterial = new THREE.ShaderMaterial({
      name: 'SunCorona',
      uniforms: { uColor: this.uSunDiscColor, uIntensity: { value: 1.6 }, uDisc: { value: sunRadius / coronaHalf } },
      vertexShader: QUAD_VERTEX, fragmentShader: SUN_CORONA_FRAGMENT,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
    });
    this.corona = new THREE.Mesh(new THREE.PlaneGeometry(coronaHalf * 2, coronaHalf * 2), this.coronaMaterial);
    this.corona.name = 'SunCorona';
    this.corona.renderOrder = -12;
    this.corona.frustumCulled = false;
    this.group.add(this.sun, this.corona);

    // --- Moon ---
    this.moonMaterial = new THREE.ShaderMaterial({
      name: 'Moon',
      uniforms: { tMoon: { value: null }, uSunDir: this.uMoonSunDir, uSunColor: this.uSunColor, uIntensity: { value: 2.2 } },
      vertexShader: MOON_VERTEX, fragmentShader: MOON_FRAGMENT, toneMapped: false,
    });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(MOON_RADIUS_KM, 64, 32), this.moonMaterial);
    this.moon.name = 'Moon';
    this._moonBodyRotation = new Float64Array(9);
    this.moon.visible = false;
    this.group.add(this.moon);

    ctx.farScene.add(this.group);
    this.update(0, ctx);
  }

  /** Loads the NASA textures and bakes the seasonal day map; reports progress through ctx.hud.setProgress (optional). */
  async load() {
    const ctx = this.ctx;
    const f = this.features;
    const loader = new THREE.TextureLoader();
    const maxAniso = ctx.renderer.capabilities.getMaxAnisotropy();
    const aniso = Math.max(1, Math.min(ctx.quality.anisotropy || 4, maxAniso));
    const E = 'textures/earth/';
    const manifest = this.lite ? null : loadTileManifest((p) => ctx.assetUrl(p));
    let total = 6 + (f.day === 'nearest' ? 1 : f.day === 'blend' ? 2 : 4) + (this.lite ? 0 : 1), done = 0;
    ctx.hud?.setProgress?.(0);
    // format: 'rgb' | 'r' (grey, one byte per texel) | 'rg' (normal map xy); noMips: bake sources sampled once
    const load = async (path, srgb, noMips = false, format = 'rgb') => {
      const t = await loader.loadAsync(ctx.assetUrl(path));
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (format === 'r') t.format = THREE.RedFormat;
      else if (format === 'rg') t.format = THREE.RGFormat;
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = noMips ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = !noMips; t.anisotropy = noMips ? 1 : aniso; t.needsUpdate = true;
      done++; ctx.hud?.setProgress?.(Math.min(1, done / total));
      return t;
    };
    const date = ctx.orbit.dateAt(ctx.time.sim);
    const opticalAssets=this.loadAtmosphereOptics();
    const [dayRes, night, clouds, water, normal, moon, aux] = await Promise.all([
      loadSeasonalDay(ctx.renderer, load, date, f.day, aniso, `${E}earth_base_m${BASE_MONTH}_8192.jpg`),
      load(`${E}earth_night_${f.night}.jpg`, false, false, 'r'),
      load(`${E}earth_clouds_${f.clouds}.jpg`, false, false, 'r'),
      load(`${E}earth_water_${f.water}.png`, false, false, 'r'),
      this.lite ? load(`${E}earth_normal_${f.normal}.jpg`, false, false, 'rg') : load(`${E}earth_relief_${f.relief}.webp`, false, false, 'rgb'),
      load('textures/sky/moon_1024.jpg', true),
      this.lite ? Promise.resolve(null) : load(`${E}earth_aux_2048.png`, false, false, 'rgb'),
    ]);
    await opticalAssets;
    this.season = dayRes.season;
    const gu = this.groundMaterial.uniforms;
    gu.tDay.value = dayRes.texture; gu.tNight.value = night; gu.tWater.value = water;
    if (this.lite) gu.tNormal.value = normal; else gu.tRelief.value = normal;
    if (manifest) {
      const m = await manifest;
      for (const k of ['day', 'night', 'relief']) if (this.tiles[k]) this.tiles[k].setIds(m[k] || []);
    }
    this.tClouds.value = clouds;
    this.moonMaterial.uniforms.tMoon.value = moon;
    this.dayTarget = dayRes.target;
    this.textures = { night, clouds, water, normal, moon };
    if (!dayRes.target) this.textures.day = dayRes.texture;
    if (!this.lite) {
      this.textures.aux = aux;
      this.tAux.value = aux;
      this.tNoise.value = this.textures.noise = createNoiseTexture();
      this.cloudMaterial.uniforms.tNight.value = night;
      // CPU copies for the weather placement (land fraction, cloud cover), 1 degree
      this.weather.setClimate(imageChannel(aux.image, 360, 180, 0), imageChannel(clouds.image, 360, 180, 0), 360, 180);
    }
    try{await this.surface.load();}catch(error){
      this.surface.failed=String(error?.message||error);
      console.warn('[Earth] sector unavailable; retaining complete globe and camera safety',this.surface.failed);
    }
    this.earth.visible = true; if (this.clouds) this.clouds.visible = true; if (this.aurora) this.aurora.visible = true;
    this.moon.visible = true;
    this.group.remove(this.placeholder);
    this.placeholder.geometry.dispose(); this.placeholder.material.dispose();
    this.placeholder = null;
  }

  /** Supply the actual optical axis in current far-render kilometres; null releases the tile window.
   * Store its ECI snapshot so changing floating origins cannot send the atlas to the wrong continent. */
  setObservationRay(originKm, directionKm) {
    const ray=this._observationRay;
    ray.enabled=!!(originKm&&directionKm&&Number.isFinite(originKm.x+originKm.y+originKm.z)
      &&Number.isFinite(directionKm.x+directionKm.y+directionKm.z)&&directionKm.lengthSq()>1e-20);
    if(!ray.enabled)return false;
    this.ctx.universe.renderToEci(originKm,ray.originEci);
    this.ctx.universe.renderDirToEci(directionKm,ray.directionEci).normalize();
    return true;
  }

  update(dt, ctx) {
    const o = ctx.orbit;
    const cam = ctx.farCamera;
    // Earth placement, orientation and lighting for the current render frame (ctx.universe): the centre is
    // (0, -6781, 0) km in the default station frame, anywhere in other frames (free camera, …)
    const C = o.earthCenterFar;
    this.earth.position.copy(C);
    if (this.placeholder) this.placeholder.position.copy(C);
    if (this.clouds) this.clouds.position.copy(C);
    if (this.aurora) this.aurora.position.copy(C);
    this.atmosphere.position.copy(C);
    this.earth.quaternion.copy(o.earthQuat);
    this.uSunDir.value.copy(o.sunDir);
    // Observer sunset colour belongs to the apparent solar disc, not to sunlight at every world point.
    // In particular, a sunlit Moon must not turn orange every time the station enters Earth's shadow.
    this.uSunDiscColor.value.copy(o.sunColor);
    this.uSunIntensity.value = 1.45 * o.solarFluxRatio;
    this.uMoonSunDir.value.copy(o.sunEci).sub(o.moonEci).normalize().applyQuaternion(o.skyQuat);
    this.moonMaterial.uniforms.uIntensity.value = 2.2 * o.solarFluxRatio;
    this.uEarthCenter.value.copy(o.earthCenterFar);
    // The same atmospheric column has the same radiance when the station enters eclipse.
    // Observer adaptation is applied to the complete camera image, preserving surface/limb continuity.
    this.uLimbBoost.value = 1;
    _qInv.copy(o.earthQuat).invert();
    this.uEarthInv.value.setFromMatrix4(_m.makeRotationFromQuaternion(_qInv));
    this.uSunDirObj.value.copy(o.sunDir).applyQuaternion(_qInv);
    // Moonlight: illuminated fraction of the disc from the phase angle (full Moon when moonDir = -sunDir)
    this.uMoonDir.value.copy(o.moonDir);
    const litFraction = 0.5 * (1 - o.sunDir.dot(o.moonDir));
    this.uMoonLight.value = MOON_LIGHT_MAX * Math.pow(litFraction, 1.6);
    const simT = ctx.time.sim;
    this.cloudShadowCache?.invalidateOld(simT);
    ctx.camera.getWorldPosition(_camKm).multiplyScalar(0.001);
    if (this.lite) {
      // 'lite': the inline cloud layer drifts rigidly eastward (robust for t up to days)
      this.cloudAngle = (CLOUD_DRIFT_RATE * simT) % (2 * Math.PI);
      this.uCloudAngle.value = this.cloudAngle;
    } else {
      this.clouds.quaternion.copy(o.earthQuat);
      const drift = (CLOUD_MAP_DRIFT * simT) / (2 * Math.PI);
      // Integrated regional winds continue advecting instead of reversing every few hours.
      // All material scales and shadows use this same simulation clock.
      this.uFlow.value.set(drift - Math.floor(drift), simT, simT, simT);
      const scale = ctx.time.scale || 1;
      const dtReal = dt / scale;
      const utcH = ((((o.epochMs + simT * 1000) / 3600000) % 24) + 24) % 24;
      this.weather.update(simT, utcH, o.subLatDeg, o.subLonDeg, dt, dtReal);
      if (this.aurora) {
        // the curtains glow only in darkness: with the Sun > 30 deg above the observer's horizon the whole visible
        // cap (20 deg from LEO) is sunlit, so the shell is skipped; from high above, part of the night side shows
        const up = _v.copy(C).negate();
        const alt = up.length() - EARTH_RADIUS_KM;
        this.aurora.visible = !!this.textures && (o.sunDir.dot(up.normalize()) < 0.5 || alt > 3000);
        this.aurora.quaternion.copy(o.earthQuat);
        this.uCamObj.value.copy(_camKm).sub(o.earthCenterFar).applyQuaternion(_qInv);
      }
      if (this.textures) {
        // Ordinary views follow the observer; the instrument uses its nearest visible surface hit.
        _v.copy(_camKm).sub(C).applyQuaternion(_qInv);
        const camAlt = _v.length() - EARTH_RADIUS_KM;
        _v.normalize();
        let lat = Math.asin(Math.max(-1, Math.min(1, _v.y))) * 180 / Math.PI, lon = Math.atan2(-_v.z, _v.x) * 180 / Math.PI;
        const focus=this.surfaceFocus,ray=this._observationRay;
        focus.hit=false;focus.mode='observer';focus.rangeKm=0;
        if(ray.enabled) {
          ctx.universe.eciToRender(ray.originEci,_opticalOrigin);
          ctx.universe.eciDirToRender(ray.directionEci,_opticalDirection);
          focus.hit=raySurfaceFootprint(_opticalOrigin,_opticalDirection,C,_qInv,EARTH_RADIUS_KM,focus);
          if(focus.hit){lat=focus.lat;lon=focus.lon;focus.mode='optical';}
        }
        const p = this._prevSub;
        let dLon = lon - p.lon; if (dLon > 180) dLon -= 360; if (dLon < -180) dLon += 360;
        const dLat = lat - p.lat;
        if (Math.abs(dLat) + Math.abs(dLon) > 1e-6 && Math.abs(dLat) + Math.abs(dLon) < 2) { p.dLat = dLat; p.dLon = dLon; }
        p.lat = lat; p.lon = lon;
        // tiles follow up to x60 (one 5-degree tile per ~1.2 s) and below ~2500 km; faster or higher, the detail
        // is not resolved and the layers fade out
        const optical=focus.mode==='optical';
        // A narrow optical field resolves remote surface detail even if the separate free camera is far away.
        // The source omits polar rows beyond 75 degrees; don't advertise a clamped neighbour as the target.
        const coverage=lat<=75&&lat>-75;
        const active = (ctx.time.paused || scale <= 60) && coverage && (optical || camAlt < 2500);
        // Loading/mip blending is a real-time display operation: moving an optic while paused
        // still needs newly arrived maps to become visible, without advancing the weather clock.
        const tileDtReal=ctx.time.realDt??dtReal;
        for (const k of TILE_UPDATE_ORDER) this.tiles[k]?.update(lat, lon, optical?0:p.dLat, optical?0:p.dLon, tileDtReal, active);
        focus.lat=lat;focus.lon=lon;focus.tileId=surfaceTileId(lat,lon);focus.withinCoverage=coverage;
        focus.dayAvailable=coverage&&!!this.tiles.day?.ids.has(focus.tileId);
        focus.nightAvailable=coverage&&!!this.tiles.night?.ids.has(focus.tileId);
        focus.dayLoaded=!!this.tiles.day?.slots.includes(focus.tileId);
        focus.nightLoaded=!!this.tiles.night?.slots.includes(focus.tileId);
        focus.detailFade=this.tiles.day?.uWin.value.w||0;
        focus.resolutionMeters=active&&focus.dayAvailable&&focus.dayLoaded&&focus.detailFade>.9?500:null;
      }
    }
    // horizon culling from the viewpoint (km; the near camera sits within metres of the station)
    this.surface.update();
    if (this.cloudCull) this.cloudCull.update(_camKm);
    if (this.aurora) this.auroraCull.update(_camKm);
    // Sun quads at a fixed distance from the camera, facing it (the camera may sit up to ~2000 km from the origin)
    if (cam) _v.copy(cam.position); else _v.set(0, 0, 0);
    this.sun.position.copy(_v).addScaledVector(o.sunDir, SUN_DISTANCE_KM);
    this.corona.position.copy(this.sun.position);
    this.sun.lookAt(_v);
    this.corona.quaternion.copy(this.sun.quaternion);
    const solarScale = Math.tan(o.sunAngularRadius) * SUN_DISTANCE_KM / this.sunRadiusKm;
    this.sun.scale.setScalar(solarScale); this.corona.scale.setScalar(solarScale);
    // IAU lunar pole/prime meridian include physical libration; optical libration follows the ephemeris.
    this.moon.position.copy(o.moonPosFar);
    const mr = bodyRotation('moon', ttFromUtcDays(o.daysSinceJ2000), this._moonBodyRotation);
    _m.set(mr[0],mr[1],mr[2],0,mr[3],mr[4],mr[5],0,mr[6],mr[7],mr[8],0,0,0,0,1);
    _moonQ.setFromRotationMatrix(_m);
    this.moon.quaternion.copy(o.skyQuat).multiply(_moonQ).multiply(MESH_TO_BODY);
  }

  async loadAtmosphereOptics(){
    const c=ATMOSPHERE_LUT;
    const load=async(name,width,height)=>{
      const response=await fetch(this.ctx.assetUrl(c.path+name));if(!response.ok)throw new Error('Atmosphere LUT HTTP'+response.status);
      const bytes=await response.arrayBuffer();if(bytes.byteLength!==width*height*16)throw new Error('Atmosphere LUT dimensions mismatch');
      const values=new Float32Array(bytes),half=new Uint16Array(values.length);
      for(let i=0;i<values.length;i++){if(!Number.isFinite(values[i])||values[i]<0||values[i]>65000)throw new Error('Invalid atmosphere LUT value');half[i]=THREE.DataUtils.toHalfFloat(values[i]);}
      const texture=new THREE.DataTexture(half,width,height,THREE.RGBAFormat,THREE.HalfFloatType);texture.name=name;texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true;return texture;
    };
    const [columns,multiple]=await Promise.all([load('columns.f32',c.columnsWidth,c.columnsHeight),load('multiple.f32',c.multipleWidth,c.multipleHeight)]);
    this.atmosphereUniforms.tAtmosphereColumns.value=columns;this.atmosphereUniforms.tAtmosphereMultiple.value=multiple;this.atmosphereOpticsReady=true;
  }

  prepareRender(camera,visibleRect){
    const cache=this.cloudShadowCache;if(!cache)return;
    try{cache.prepare(camera,visibleRect);}catch(error){cache.enabled=false;cache.uniforms.uCloudShadowReady.value=0;console.error('[Earth] cloud shadow cache failed; using inline field',error);}
  }

  dispose() {
    this.surface?.dispose();
    this.cloudShadowCache?.dispose();
    this.ozoneLut?.dispose();
    this.atmosphereUniforms.tAtmosphereColumns.value?.dispose();this.atmosphereUniforms.tAtmosphereMultiple.value?.dispose();
    this.ctx.farScene.remove(this.group);
    this.group.traverse((obj) => { obj.geometry?.dispose(); obj.material?.dispose?.(); });
    if (this.textures) for (const t of Object.values(this.textures)) t?.dispose();
    this.dayTarget?.dispose();
    for (const t of Object.values(this.tiles)) t?.dispose();
  }
}
