import * as THREE from "three";

/** A cricketer made of simple shapes. The parts that move are kept, so that they can run, bowl and bat. */
export interface Figure {
  root: THREE.Group;
  legs: [THREE.Mesh, THREE.Mesh];
  arm: THREE.Group;
  /** How far this figure has run, which swings the legs. */
  stride: number;
}

const leg = new THREE.CapsuleGeometry(0.075, 0.3, 3, 8).translate(0, -0.2, 0);
const body = new THREE.CapsuleGeometry(0.17, 0.27, 4, 12);
const limb = new THREE.CapsuleGeometry(0.055, 0.3, 3, 8).translate(0, -0.18, 0);
const head = new THREE.SphereGeometry(0.125, 16, 12);
const cap = new THREE.SphereGeometry(0.14, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const peak = new THREE.CylinderGeometry(0.11, 0.11, 0.02, 14);
const blade = new THREE.BoxGeometry(0.11, 0.5, 0.045).translate(0, -0.34, 0);
const handle = new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8);
const pad = new THREE.BoxGeometry(0.15, 0.32, 0.08);
const blob = new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2);

const skin = new THREE.MeshLambertMaterial({ color: "#b9805a" });
const wood = new THREE.MeshLambertMaterial({ color: "#f0cf94" });
const white = new THREE.MeshLambertMaterial({ color: "#fff6ea" });
const shade = new THREE.MeshBasicMaterial({
  color: "#04140b",
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
});

export function createFigure(color: string, { hasBat = false } = {}): Figure {
  const shirt = new THREE.MeshLambertMaterial({ color });
  const trousers = new THREE.MeshLambertMaterial({ color: new THREE.Color(color).multiplyScalar(0.55) });
  const root = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };
  const legs: Figure["legs"] = [add(leg, trousers, -0.09, 0.45), add(leg, trousers, 0.09, 0.45)];
  add(body, shirt, 0, 0.72);
  add(head, skin, 0, 1.12);
  add(cap, shirt, 0, 1.14);
  add(peak, shirt, 0, 1.14, 0.09);
  const shadow = add(blob, shade, 0, 0.02);
  shadow.renderOrder = 1;

  const left = new THREE.Mesh(limb, shirt);
  left.position.set(-0.22, 0.92, 0);
  left.rotation.z = -0.25;
  root.add(left);
  const arm = new THREE.Group();
  arm.position.set(0.2, 0.92, 0);
  arm.add(new THREE.Mesh(limb, shirt));
  if (hasBat) {
    const bat = new THREE.Group();
    bat.position.set(0, -0.36, 0.03);
    bat.add(new THREE.Mesh(blade, wood), new THREE.Mesh(handle, trousers));
    arm.add(bat);
    for (const each of legs) {
      const guard = new THREE.Mesh(pad, white);
      guard.position.set(0, -0.24, 0.06);
      each.add(guard);
    }
  }
  root.add(arm);
  root.scale.setScalar(0.95);
  return { root, legs, arm, stride: 0 };
}

/** Puts a figure somewhere. The legs swing by the distance that it has moved. */
export function moveFigure(figure: Figure, x: number, z: number): void {
  const { root, legs } = figure;
  const [dx, dz] = [x - root.position.x, z - root.position.z];
  const distance = Math.hypot(dx, dz);
  root.position.set(x, 0, z);
  if (distance > 0.002 && distance < 1) {
    figure.stride += distance * 5;
    root.rotation.y = Math.atan2(dx, dz);
  }
  const swing = distance > 0.002 ? Math.sin(figure.stride) * 0.8 : 0;
  legs[0].rotation.x += (swing - legs[0].rotation.x) * 0.5;
  legs[1].rotation.x += (-swing - legs[1].rotation.x) * 0.5;
}
