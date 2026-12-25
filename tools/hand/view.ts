// Clay viewer for meshes on their way through the build. Loads .shots/hand/<name>.mesh (see mesh.ts dump()).
import * as THREE from 'three/webgpu'
import { attribute, vec3 } from 'three/tsl'
const renderer = new THREE.WebGPURenderer({ antialias: true }); await renderer.init()
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.AgXToneMapping; renderer.shadowMap.enabled = true
document.body.append(renderer.domElement)
const scene = new THREE.Scene(); scene.background = new THREE.Color('#333')
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.01, 10)
const key = new THREE.DirectionalLight('#fff', 3.2), rim = new THREE.DirectionalLight('#cde', 0.8)
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.normalBias = 0.0005; key.shadow.bias = -0.0003
Object.assign(key.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 3 })
scene.add(key, rim, new THREE.HemisphereLight('#fff', '#555', 0.6))
let group = new THREE.Group(); scene.add(group)
interface V { mesh: string; cam?: number[]; look?: number[]; up?: number[]; fov?: number; light?: number[]; wire?: boolean; flat?: boolean; color?: boolean; x?: number }
Object.assign(window, { async shot(s: V) {
  scene.remove(group); group = new THREE.Group(); scene.add(group)
  const b = await (await fetch(`/.shots/hand/${s.mesh}.mesh?${Math.random()}`)).arrayBuffer(), h = new Uint32Array(b, 0, 4)
  const g = new THREE.BufferGeometry(), pos = new Float32Array(b, 16, h[0] * 3)
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(b, 16 + h[0] * 12, h[1] * 3), 1))
  if (h[2]) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b, 16 + h[0] * 12 + h[1] * 12, h[0] * 3), 3))
  g.computeVertexNormals(); g.computeBoundingBox()
  const c = g.boundingBox!.getCenter(new THREE.Vector3()), m = new THREE.MeshPhysicalNodeMaterial({ color: '#b9aea5', roughness: 0.55, flatShading: !!s.flat, side: THREE.DoubleSide })
  if (s.color && h[2]) m.colorNode = vec3(attribute('color', 'vec3') as any)
  const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; group.add(o)
  if (s.wire) group.add(new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ color: '#134', wireframe: true, polygonOffset: true, polygonOffsetFactor: -1 })))
  const look = s.look ? new THREE.Vector3(...s.look) : c
  camera.fov = s.fov ?? 30; camera.aspect = innerWidth / innerHeight; camera.position.fromArray(s.cam ?? [0, 0.5, 0]).add(look); camera.up.fromArray(s.up ?? [0, 0, -1]); camera.lookAt(look); camera.updateProjectionMatrix()
  key.position.fromArray(s.light ?? [-0.7, 0.5, 0.2]).add(look); key.target.position.copy(look); key.target.updateMatrixWorld(); rim.position.set(0.7, 0.3, -0.6).add(look)
  for (let i = 0; i < 3; i++) { renderer.render(scene, camera); await new Promise(requestAnimationFrame) }
} })
document.documentElement.dataset.ready = '1'
