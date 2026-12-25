import {Euler, Matrix4} from 'three';

// Ownership cannot live in userData: Material.copy serializes that object as JSON.
const owners = new WeakMap();

/** A room's reflected surroundings follow the room, never the individual moving door/tool.
 * Materials share one Euler by reference; no draw callback, new probe or per-frame allocation.
 * The existing procedural PMREM remains an approximation of the room's appearance. */
export class MaterialEnvironmentFrame {
  constructor(owner, localMatrix = null, name = owner.name || 'interior') {
    this.owner = owner;
    this.localMatrix = localMatrix?.clone() || new Matrix4();
    this.name = name;
    this.rotation = new Euler();
    this._world = new Matrix4();
    this._orientation = new Matrix4();
    this.update();
  }
  bind(material) {
    if (!material?.envMap || !material.envMapRotation) return material;
    const existing = owners.get(material);
    if (existing && existing !== this) throw new Error(`Reflection material shared between rooms: ${material.name}`);
    material.envMapRotation = this.rotation;
    material.userData.environmentFrame = this.name;
    owners.set(material, this);
    return material;
  }
  update() {
    this.owner.updateWorldMatrix(true, false);
    this._world.multiplyMatrices(this.owner.matrixWorld, this.localMatrix);
    this._orientation.extractRotation(this._world);
    this.rotation.setFromRotationMatrix(this._orientation);
  }
}

export function materialEnvironmentFrame(material) { return owners.get(material) || null; }
export function inheritMaterialEnvironmentFrame(source, material) {
  return owners.get(source)?.bind(material) || material;
}
