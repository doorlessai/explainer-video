/**
 * explainer-video · core/runtime/glb-loader.js
 * Deterministic `.glb` (glTF 2.0) asset helpers for ExplainerStage:
 * 1. GLTFLoader + DRACOLoader wrapper with scale/bbox normalization to stage units.
 * 2. Studio PBR/shadow defaults for imported meshes.
 * 3. Absolute-time THREE.AnimationMixer sync (scrub-safe for headless capture).
 * 4. Screen-space Box3 projection registered into `readcheck` obstacles so 2D text avoids 3D models.
 */

import * as THREE from "/node_modules/three/build/three.module.js";
import { GLTFLoader } from "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "/node_modules/three/examples/jsm/loaders/DRACOLoader.js";

export { THREE };

/** Local decoder path (rewritten to ../vendor/jsm/libs/draco/ in GitHub Pages docs builds). */
export const DEFAULT_DRACO_DECODER_PATH = "/node_modules/three/examples/jsm/libs/draco/";

function resolveDecoderPath(input) {
  if (!input) return input;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(input) || input.startsWith("/")) return input;
  // Relative paths are resolved against this module so docs/runtime/ and copy-deployed
  // pages find their vendored decoder regardless of the demo page's own URL depth.
  return new URL(input, import.meta.url).href;
}

/**
 * Creates a GLTFLoader with a DRACOLoader wired for local Draco-compressed `.glb` files.
 */
export function createGLTFLoader({ draco = true, dracoDecoderPath = DEFAULT_DRACO_DECODER_PATH } = {}) {
  const loader = new GLTFLoader();
  let dracoLoader = null;
  if (draco) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(resolveDecoderPath(dracoDecoderPath));
    loader.setDRACOLoader(dracoLoader);
  }
  return { loader, dracoLoader };
}

/**
 * Applies deterministic studio PBR/shadow defaults to every imported mesh.
 * Keeps author-authored colors, textures, metalness, roughness and emissive values intact.
 */
export function applyStudioPBR(object, opts = {}) {
  const {
    castShadow = true,
    receiveShadow = true,
    envMapIntensity = 1.0,
    materialHook = null,
  } = opts;

  let meshCount = 0;
  object.traverse((child) => {
    if (!child.isMesh && !child.isSkinnedMesh) return;
    meshCount++;
    child.castShadow = castShadow;
    child.receiveShadow = receiveShadow;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of materials) {
      if (!mat) continue;
      if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
        mat.envMapIntensity = envMapIntensity;
      }
      if (typeof materialHook === "function") materialHook(mat, child);
    }
  });
  return meshCount;
}

/**
 * Computes an accurate world-space Box3, refreshing cached skinned/instanced bounds so
 * animated rigs project their current pose instead of the bind pose.
 */
export function computeObjectBounds(object, box = new THREE.Box3()) {
  if (!object) throw new Error("computeObjectBounds requires an Object3D");
  object.updateWorldMatrix(true, true);
  box.makeEmpty();
  object.traverse((child) => {
    // Include any renderable with geometry (Mesh, SkinnedMesh, InstancedMesh, Points, Line, Sprite).
    if (!child.geometry && !child.isSprite) return;
    if (child.isSkinnedMesh || child.isInstancedMesh) {
      child.boundingBox = null;
      child.computeBoundingBox?.();
    }
    box.expandByObject(child, false);
  });
  return box;
}

/**
 * Uniformly scales and anchors an Object3D to standard stage units without touching
 * animation tracks (normalization live on a parent pivot group).
 */
export function normalizeGLBModel(content, opts = {}) {
  const {
    normalize = true,
    fit = "max", // "max" | "width" | "height"
    targetSize = 4.0,
    targetWidth = null,
    targetHeight = null,
    anchor = "bottom", // "bottom" | "center" | "none"
    center = true,
    // Optional precomputed source bounds (e.g. posed timeline union). Falls back to bind/current pose.
    bounds = null,
  } = opts;

  content.updateMatrixWorld(true);
  const rawBox = bounds && bounds.isBox3 ? bounds.clone() : computeObjectBounds(content);
  const empty = rawBox.isEmpty();
  const rawSize = empty ? new THREE.Vector3() : rawBox.getSize(new THREE.Vector3());
  const rawCenter = empty ? new THREE.Vector3() : rawBox.getCenter(new THREE.Vector3());
  let scale = 1;

  if (normalize && !empty) {
    if (fit === "height" || targetHeight !== null) {
      const goal = targetHeight !== null ? targetHeight : targetSize;
      if (rawSize.y > 1e-6) scale = goal / rawSize.y;
    } else if (fit === "width" || targetWidth !== null) {
      const goal = targetWidth !== null ? targetWidth : targetSize;
      if (rawSize.x > 1e-6) scale = goal / rawSize.x;
    } else {
      const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);
      if (maxDim > 1e-6) scale = targetSize / maxDim;
    }
  }

  const offset = new THREE.Vector3();
  if (!empty) {
    if (anchor === "bottom") {
      if (center) {
        offset.x = -rawCenter.x * scale;
        offset.z = -rawCenter.z * scale;
      }
      offset.y = -rawBox.min.y * scale;
    } else if (anchor === "center") {
      offset.set(-rawCenter.x * scale, -rawCenter.y * scale, -rawCenter.z * scale);
    } else if (center) {
      offset.x = -rawCenter.x * scale;
      offset.z = -rawCenter.z * scale;
    }
  }

  const pivot = new THREE.Group();
  pivot.name = "GLB-Normalization-Pivot";
  pivot.add(content);
  pivot.scale.setScalar(scale);
  pivot.position.copy(offset);

  const normalizedBox = empty
    ? new THREE.Box3()
    : new THREE.Box3(
        rawBox.min.clone().multiplyScalar(scale).add(offset),
        rawBox.max.clone().multiplyScalar(scale).add(offset)
      );

  return {
    pivot,
    metrics: {
      rawBox,
      rawSize,
      rawCenter,
      scale,
      offset,
      size: rawSize.clone().multiplyScalar(scale),
      box: normalizedBox,
    },
  };
}

function toLoopMode(loop) {
  if (loop === "once" || loop === "once-clamp" || loop === false) return THREE.LoopOnce;
  if (loop === "pingpong" || loop === "ping-pong") return THREE.LoopPingPong;
  return THREE.LoopRepeat;
}

function selectClips(animations, selector) {
  if (selector === "") {
    throw new Error("GLB animation clip selector must not be an empty string");
  }
  if (typeof selector === "boolean") {
    throw new Error(`GLB animation clip selector must not be a boolean (got ${selector})`);
  }
  if (Array.isArray(selector)) {
    return selector.flatMap((s) => selectClips(animations, s));
  }
  if (!animations.length) return [];
  if (selector === "all") return animations.slice();
  if (selector === undefined || selector === null) return [animations[0]];
  if (typeof selector === "number") {
    const clip = animations[selector];
    if (!clip) throw new Error(`GLB animation clip index ${selector} out of range (0..${animations.length - 1})`);
    return [clip];
  }
  const byName = animations.find((c) => c.name === selector);
  if (byName) return [byName];
  const idx = Number(selector);
  if (Number.isInteger(idx) && animations[idx]) return [animations[idx]];
  const known = animations.map((c, i) => `${i}:${c.name || "(unnamed)"}`).join(", ");
  throw new Error(`GLB animation clip "${selector}" not found. Available: ${known}`);
}

/**
 * Wraps THREE.AnimationMixer with absolute-time scrubbing. Calling `setTime(t)` always yields
 * the exact same pose for the same `t`, regardless of seek direction or prior frames.
 */
export function createAnimationSync(mixer, animations, opts = {}) {
  const {
    clip = 0,
    loop = "repeat",
    speed = 1,
    offset = 0,
    weight = 1,
    clampWhenFinished = null,
  } = opts;

  const actionsByClip = new Map();
  let activeActions = [];
  let activeClips = [];
  let currentTime = 0;
  let currentSpeed = speed;
  let currentOffset = offset;

  function configureAction(action, loopMode, actionOpts = {}) {
    const mode = actionOpts.loop ?? loopMode;
    const threeLoop = toLoopMode(mode);
    const repetitions = threeLoop === THREE.LoopOnce ? 1 : Infinity;
    action.setLoop(threeLoop, repetitions);
    action.clampWhenFinished = actionOpts.clampWhenFinished ?? clampWhenFinished ?? threeLoop === THREE.LoopOnce;
    // Speed/offset are applied to absolute mixer time in applyTime(); keep timeScale at 1
    // so the scrub stays an exact function of t (not a stateful integration).
    action.timeScale = 1;
    action.setEffectiveWeight(actionOpts.weight ?? weight);
    action.reset();
  }

  function actionFor(clipObj) {
    if (!actionsByClip.has(clipObj)) {
      actionsByClip.set(clipObj, mixer.clipAction(clipObj));
    }
    return actionsByClip.get(clipObj);
  }

  function stopAll() {
    for (const action of activeActions) action.stop();
    activeActions = [];
    activeClips = [];
  }

  function applyTime(t, actionOpts = {}) {
    currentTime = Number.isFinite(t) ? t : 0;
    const localTime = currentTime * (actionOpts.speed ?? currentSpeed) + (actionOpts.offset ?? currentOffset);
    if (!activeActions.length) return localTime;
    for (const action of activeActions) {
      // reset() restores paused/enabled/loopCount so backward seeks and one-shot clamp stay deterministic.
      action.reset();
    }
    mixer.setTime(Math.max(0, localTime));
    return localTime;
  }

  function setClip(selector = clip, actionOpts = {}) {
    // Resolve/validate selector before touching any live actions or speed/offset state,
    // so a failed selection leaves the previous clip/pose intact.
    const nextClips = selectClips(animations, selector);
    stopAll();
    currentSpeed = actionOpts.speed ?? speed;
    currentOffset = actionOpts.offset ?? offset;
    activeClips = nextClips;
    activeActions = activeClips.map((clipObj) => {
      const action = actionFor(clipObj);
      configureAction(action, actionOpts.loop ?? loop, { ...actionOpts, speed: currentSpeed, offset: currentOffset });
      action.play();
      return action;
    });
    return applyTime(currentTime, { ...actionOpts, speed: currentSpeed, offset: currentOffset });
  }

  function setTime(t, actionOpts = {}) {
    return applyTime(t, actionOpts);
  }

  function getDuration() {
    return activeClips.reduce((max, c) => Math.max(max, c.duration || 0), 0);
  }

  setClip(clip, {});

  return {
    mixer,
    get actions() {
      return activeActions.slice();
    },
    get activeClips() {
      return activeClips.slice();
    },
    get duration() {
      return getDuration();
    },
    setClip,
    setTime,
    stop: stopAll,
  };
}

/**
 * Loads a local `.glb`/`.gltf`, normalizes its scale/pivot, applies studio PBR shadow defaults,
 * and returns a deterministic animation scrubber plus readcheck bounds helper.
 */
export async function loadGLB(url, opts = {}) {
  if (!url || typeof url !== "string") {
    throw new TypeError("loadGLB(url, options) requires a URL string");
  }

  const {
    draco = true,
    dracoDecoderPath = DEFAULT_DRACO_DECODER_PATH,
    gltfLoader = null,
    dracoLoader: providedDracoLoader = null,
    onProgress = undefined,
    normalize = true,
    fit = "max",
    targetSize = 4.0,
    targetWidth = null,
    targetHeight = null,
    anchor = "bottom",
    center = true,
    pbr = true,
    castShadow = true,
    receiveShadow = true,
    envMapIntensity = 1.0,
    materialHook = null,
    clip = 0,
    loop = "repeat",
    speed = 1,
    offset = 0,
    weight = 1,
    clampWhenFinished = null,
    name = null,
  } = opts;

  let loader = gltfLoader;
  let ownedDracoLoader = null;
  if (!loader) {
    const pair = createGLTFLoader({ draco, dracoDecoderPath });
    loader = pair.loader;
    ownedDracoLoader = pair.dracoLoader;
  }
  let gltf;
  try {
    gltf = await loader.loadAsync(url, onProgress);
  } catch (err) {
    // Only dispose the DRACOLoader we created; a caller-provided loader may be reused.
    ownedDracoLoader?.dispose?.();
    throw new Error(`Failed to load GLB "${url}": ${err?.message || err}`);
  }

  const content = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  if (!content) {
    ownedDracoLoader?.dispose?.();
    throw new Error(`GLB "${url}" did not contain a scene`);
  }

  if (pbr) {
    applyStudioPBR(content, { castShadow, receiveShadow, envMapIntensity, materialHook });
  }

  const animations = Array.isArray(gltf.animations) ? gltf.animations : [];
  const mixer = new THREE.AnimationMixer(content);
  const sync = createAnimationSync(mixer, animations, {
    clip,
    loop,
    speed,
    offset,
    weight,
    clampWhenFinished,
  });

  // Sample posed world bounds deterministically across the selected clip timeline so
  // normalization accounts for animation extents rather than the bind pose.
  const posedBox = new THREE.Box3();
  const sampleCount = 16;
  const sampleSpan = Math.abs(speed) > 1e-9 ? sync.duration / Math.abs(speed) : 0;
  if (sampleSpan > 0) {
    for (let i = 0; i <= sampleCount; i++) {
      sync.setTime((sampleSpan * i) / sampleCount);
      content.updateMatrixWorld(true);
      const sampleBox = computeObjectBounds(content, new THREE.Box3());
      if (!sampleBox.isEmpty()) posedBox.union(sampleBox);
    }
  } else {
    sync.setTime(0);
    content.updateMatrixWorld(true);
    const sampleBox = computeObjectBounds(content, new THREE.Box3());
    if (!sampleBox.isEmpty()) posedBox.union(sampleBox);
  }
  // Return to the initial clip pose (t=0 under the existing applyTime semantics).
  sync.setTime(0);
  content.updateMatrixWorld(true);

  const { pivot, metrics } = normalizeGLBModel(content, {
    normalize,
    fit,
    targetSize,
    targetWidth,
    targetHeight,
    anchor,
    center,
    bounds: posedBox,
  });

  const root = new THREE.Group();
  root.name = name || "GLB-Model";
  root.add(pivot);

  let modelDisposed = false;
  const model = {
    root,
    pivot,
    content,
    gltf,
    animations,
    clipNames: animations.map((c) => c.name || ""),
    mixer,
    sync,
    metrics,
    bounds: metrics.box,
    getDuration: () => sync.duration,
    setTime(t, actionOpts) {
      return sync.setTime(t, actionOpts);
    },
    setClip(selector, actionOpts) {
      return sync.setClip(selector, actionOpts);
    },
    getWorldBounds(target = new THREE.Box3()) {
      return computeObjectBounds(root, target);
    },
    registerBounds(stage, camera, boundOpts = {}) {
      return registerGLBBounds(stage, model, camera, boundOpts);
    },
    applyPBR(pbrOpts = {}) {
      return applyStudioPBR(content, {
        castShadow,
        receiveShadow,
        envMapIntensity,
        materialHook,
        ...pbrOpts,
      });
    },
    dispose() {
      if (modelDisposed) return;
      modelDisposed = true;
      sync.stop();
      mixer.stopAllAction();
      mixer.uncacheRoot(content);
      const disposed = new Set();
      const disposedSkeletons = new Set();
      content.traverse((child) => {
        if (child.isSkinnedMesh && child.skeleton && !disposedSkeletons.has(child.skeleton)) {
          disposedSkeletons.add(child.skeleton);
          child.skeleton.dispose?.();
        }
        if (child.geometry && !disposed.has(child.geometry)) {
          disposed.add(child.geometry);
          child.geometry.dispose?.();
        }
        const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
        for (const mat of mats) {
          if (disposed.has(mat)) continue;
          disposed.add(mat);
          for (const key of Object.keys(mat)) {
            const val = mat[key];
            if (val && val.isTexture && !disposed.has(val)) {
              disposed.add(val);
              val.dispose?.();
            }
          }
          mat.dispose?.();
        }
      });
      if (ownedDracoLoader) ownedDracoLoader.dispose?.();
    },
  };

  return model;
}

/**
 * Projects a 3D Box3 (or Object3D world bounds) into ExplainerStage screen pixels.
 * Returns null when the box is entirely behind the camera or outside the viewport.
 */
export function projectBox3ToStage(boxOrObject, camera, stage, opts = {}) {
  const {
    padding = 0,
    clampToViewport = true,
    label = "",
  } = opts;

  if (!camera || !stage) throw new Error("projectBox3ToStage requires a camera and stage");
  const box = boxOrObject?.isBox3 ? boxOrObject.clone() : computeObjectBounds(boxOrObject);
  if (box.isEmpty()) return null;

  const width = stage.W ?? stage.width ?? 1920;
  const height = stage.H ?? stage.height ?? 1080;
  const near = camera.near || 0.1;

  camera.updateMatrixWorld(true);
  if (camera.isPerspectiveCamera) camera.aspect = width / height;
  if (typeof camera.updateProjectionMatrix === "function") camera.updateProjectionMatrix();

  const min = box.min;
  const max = box.max;
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  let inFront = 0;
  let total = 0;
  const v = new THREE.Vector3();

  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        v.set(ix ? max.x : min.x, iy ? max.y : min.y, iz ? max.z : min.z);
        v.applyMatrix4(camera.matrixWorldInverse);
        total++;
        if (v.z <= -near) inFront++;
        else v.z = -near;
        v.applyMatrix4(camera.projectionMatrix);
        const sx = (v.x * 0.5 + 0.5) * width;
        const sy = (-v.y * 0.5 + 0.5) * height;
        if (sx < xMin) xMin = sx;
        if (sx > xMax) xMax = sx;
        if (sy < yMin) yMin = sy;
        if (sy > yMax) yMax = sy;
      }
    }
  }

  if (inFront === 0) return null;

  const pad = typeof padding === "number" ? padding : 0;
  const padX = typeof padding === "object" && padding ? padding.x ?? 0 : pad;
  const padY = typeof padding === "object" && padding ? padding.y ?? 0 : pad;
  xMin -= padX;
  xMax += padX;
  yMin -= padY;
  yMax += padY;

  if (clampToViewport) {
    xMin = Math.max(0, xMin);
    yMin = Math.max(0, yMin);
    xMax = Math.min(width, xMax);
    yMax = Math.min(height, yMax);
  }
  if (xMax - xMin < 1e-3 || yMax - yMin < 1e-3) return null;

  return {
    x0: Math.round(xMin),
    y0: Math.round(yMin),
    x1: Math.round(xMax),
    y1: Math.round(yMax),
    width: Math.round(xMax - xMin),
    height: Math.round(yMax - yMin),
    label,
  };
}

/**
 * Projects a loaded GLB / Object3D world bounds and registers them as a `readcheck`
 * obstacle, so any 2D text overlapping the 3D model is reported by the QA gate.
 */
export function registerGLBBounds(stage, objectOrModel, camera, opts = {}) {
  if (!stage || typeof stage.registerObstacleRect !== "function") {
    throw new Error("registerGLBBounds requires an ExplainerStage instance");
  }
  const object = objectOrModel?.root || objectOrModel;
  const label = opts.label || objectOrModel?.name || object?.name || "GLB model";
  const box = opts.box?.isBox3 ? opts.box : computeObjectBounds(object);
  if (box.isEmpty()) return null;
  const rect = projectBox3ToStage(box, camera, stage, { ...opts, label });
  if (!rect) return null;
  const record = stage.registerObstacleRect({
    ...rect,
    role: opts.role || "3d-object",
    label,
    avoid: opts.avoid !== false,
    alpha: opts.alpha ?? 1,
    padding: opts.padding ?? 0,
  });
  return record;
}
