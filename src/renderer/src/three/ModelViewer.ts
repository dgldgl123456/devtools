import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import URDFLoader from 'urdf-loader'
import type { URDFJoint, URDFLink, URDFMimicJoint, URDFRobot } from 'urdf-loader'

export type ModelViewName = 'front' | 'side' | 'top' | 'iso'

export interface ModelJointInfo {
  name: string
  jointType: string
  movable: boolean
  supported: boolean
  mimicJoint: string | null
  mimicMultiplier: number
  mimicOffset: number
  lower: number
  upper: number
  value: number
}

export interface ModelLoadStats {
  robotName: string
  linkCount: number
  jointCount: number
  movableJointCount: number
  meshCount: number
  triangleCount: number
}

export interface ModelLoadResult {
  stats: ModelLoadStats
  joints: ModelJointInfo[]
  failedAssets: string[]
}

export interface ModelSelection {
  linkName: string
  jointName: string | null
}

export interface ModelToggles {
  grid: boolean
  axes: boolean
  frames: boolean
  wireframe: boolean
}

export interface ModelViewerCallbacks {
  onSelection?: (selection: ModelSelection | null) => void
  onContextLost?: () => void
}

interface HighlightedMesh {
  mesh: THREE.Mesh
  base: THREE.Material | THREE.Material[]
  highlight: THREE.Material | THREE.Material[]
}

const MOVABLE_TYPES = new Set(['revolute', 'continuous', 'prismatic'])
const ANGULAR_TYPES = new Set(['revolute', 'continuous'])
const VIEW_DIRECTIONS: Record<ModelViewName, THREE.Vector3> = {
  front: new THREE.Vector3(1, 0.08, 0),
  side: new THREE.Vector3(0, 0.08, -1),
  top: new THREE.Vector3(0.001, 1, 0),
  iso: new THREE.Vector3(1, 0.75, -1)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? '未知错误')
}

function assetLabel(value: string): string {
  const clean = value.startsWith('missing:') ? value.slice('missing:'.length) : value
  const withoutQuery = clean.split(/[?#]/)[0]
  const parts = withoutQuery.replace(/\\/g, '/').split('/')
  const label = parts[parts.length - 1] || withoutQuery
  try {
    return decodeURIComponent(label)
  } catch {
    return label
  }
}

function isMimicJoint(joint: URDFJoint): joint is URDFMimicJoint {
  return Boolean((joint as URDFMimicJoint).mimicJoint)
}

function isMovableJoint(joint: URDFJoint): boolean {
  return MOVABLE_TYPES.has(joint.jointType) && !isMimicJoint(joint)
}

function jointRange(joint: URDFJoint): [number, number] {
  if (joint.jointType === 'continuous') return [-Math.PI, Math.PI]
  const lower = Number.isFinite(joint.limit?.lower) ? joint.limit.lower : 0
  const upper = Number.isFinite(joint.limit?.upper) ? joint.limit.upper : 0
  return lower <= upper ? [lower, upper] : [upper, lower]
}

/**
 * Three.js implementation of the URDF viewer. It owns the WebGL context,
 * camera controls, model resources and joint pose. No device or IPC access
 * happens from this class; the Vue page supplies a parsed URDF document and
 * forwards only local UI actions.
 */
export class ModelViewer {
  private readonly canvas: HTMLCanvasElement
  private readonly container: HTMLElement
  private readonly callbacks: ModelViewerCallbacks
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly robotRoot = new THREE.Group()
  private readonly keyLight = new THREE.DirectionalLight(0xffffff, 2.2)
  private readonly fillLight = new THREE.DirectionalLight(0xc6d7f3, 0.9)
  private readonly resizeObserver: ResizeObserver
  private readonly raycaster = new THREE.Raycaster()
  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>()
  private readonly toggles: ModelToggles = { grid: true, axes: false, frames: false, wireframe: false }
  private readonly helpers = { axes: [] as THREE.Object3D[], frames: [] as THREE.Object3D[] }

  private robot: URDFRobot | null = null
  private ground: THREE.GridHelper | null = null
  private highlighted: HighlightedMesh[] = []
  private selectedLink: URDFLink | null = null
  private modelSize = 1
  private loadToken = 0
  private renderUntil = 0
  private animationFrame = 0
  private active = true
  private disposed = false
  private pointerDown: { x: number; y: number; button: number } | null = null

  constructor(canvas: HTMLCanvasElement, container: HTMLElement, callbacks: ModelViewerCallbacks = {}) {
    this.canvas = canvas
    this.container = container
    this.callbacks = callbacks

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.setClearColor(0x000000, 0)

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.005, 200)
    this.camera.position.set(1.6, 1.2, -1.6)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.screenSpacePanning = true
    this.controls.target.set(0, 0.35, 0)

    this.scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x1f3a6b, 1.6))
    this.scene.add(this.keyLight, this.keyLight.target)
    this.scene.add(this.fillLight)

    // URDF is Z-up while three.js is Y-up. Rotate the model root once.
    this.robotRoot.rotation.x = -Math.PI / 2
    this.scene.add(this.robotRoot)

    this.controls.addEventListener('change', this.handleControlsChange)
    this.canvas.addEventListener('pointerdown', this.handlePointerDown)
    this.canvas.addEventListener('pointerup', this.handlePointerUp)
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost)
    this.resizeObserver = new ResizeObserver(() => this.refreshViewport())
    this.resizeObserver.observe(this.container)

    this.refreshViewport()
    this.requestRender(200)
    this.animationFrame = requestAnimationFrame(this.tick)
  }

  getToggles(): ModelToggles {
    return { ...this.toggles }
  }

  setActive(active: boolean): void {
    if (this.active === active || this.disposed) return
    this.active = active
    if (!active) {
      cancelAnimationFrame(this.animationFrame)
      this.animationFrame = 0
      return
    }
    this.refreshViewport()
    this.requestRender(350)
    this.animationFrame = requestAnimationFrame(this.tick)
  }

  refreshViewport(): void {
    if (this.disposed) return
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    if (width <= 0 || height <= 0) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.requestRender(350)
  }

  setToggle(key: keyof ModelToggles, value: boolean): void {
    this.toggles[key] = value
    this.applyToggles()
  }

  setView(view: ModelViewName): void {
    this.fitView(view)
  }

  fit(): void {
    this.fitView(null)
  }

  setJointValue(name: string, value: number): number {
    const robot = this.robot
    const joint = robot?.joints[name]
    if (!robot || !joint || !isMovableJoint(joint) || !Number.isFinite(value)) {
      return joint?.jointValue?.[0] ?? 0
    }
    robot.setJointValue(name, value)
    this.requestRender()
    return joint.jointValue[0] ?? 0
  }

  setAllJointsZero(): Record<string, number> {
    const values: Record<string, number> = {}
    if (!this.robot) return values
    for (const joint of Object.values(this.robot.joints)) {
      if (!isMovableJoint(joint)) continue
      this.robot.setJointValue(joint.name, 0)
      values[joint.name] = joint.jointValue[0] ?? 0
    }
    this.requestRender()
    return values
  }

  getJointValue(name: string): number {
    return this.robot?.joints[name]?.jointValue?.[0] ?? 0
  }

  getPose(): Record<string, number> {
    const pose: Record<string, number> = {}
    if (!this.robot) return pose
    for (const joint of Object.values(this.robot.joints)) {
      if (!isMovableJoint(joint)) continue
      pose[joint.name] = Number((joint.jointValue[0] ?? 0).toFixed(6))
    }
    return pose
  }

  selectJoint(name: string): void {
    const robot = this.robot
    if (!robot) return
    const joint = robot.joints[name]
    if (!joint) return
    const child = Object.values(robot.links).find((link) => link.parent === joint)
    if (child) this.selectLink(child)
  }

  clearSelection(): void {
    for (const entry of this.highlighted) {
      const material = entry.mesh.material
      if (Array.isArray(material)) material.forEach((item) => item.dispose())
      else material?.dispose()
      entry.mesh.material = entry.base
      delete entry.mesh.userData.baseMaterial
    }
    this.highlighted = []
    this.selectedLink = null
    this.callbacks.onSelection?.(null)
    this.requestRender()
  }

  async loadModel(document: Document, fallbackName = '未命名模型'): Promise<ModelLoadResult | null> {
    const token = ++this.loadToken
    const failedAssets = new Set<string>()
    const meshTasks: Promise<void>[] = []
    const loader = new URDFLoader()
    loader.parseVisual = true
    loader.parseCollision = false
    loader.loadMeshCb = (url, manager, material, done) => {
      if (url.startsWith('missing:')) {
        failedAssets.add(assetLabel(url))
        done(new THREE.Group())
        return
      }
      const task = this.loadMeshObject(url, manager, material)
        .then((object) => {
          done(object)
        })
        .catch(() => {
          failedAssets.add(assetLabel(url))
          // An empty group without an Error keeps URDFLoader from logging every
          // missing asset to the developer console; the page reports failures.
          done(new THREE.Group())
        })
      meshTasks.push(task)
    }

    let robot: URDFRobot
    try {
      robot = loader.parse(document)
      if (!robot) throw new Error('URDFLoader 没有返回机器人节点')
    } catch (error) {
      throw new Error(`URDF 解析失败：${errorMessage(error)}`)
    }

    await Promise.all(meshTasks)
    if (token !== this.loadToken) {
      this.disposeDetachedRobot(robot)
      return null
    }
    return this.installRobot(robot, fallbackName, failedAssets)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.loadToken += 1
    cancelAnimationFrame(this.animationFrame)
    this.resizeObserver.disconnect()
    this.controls.removeEventListener('change', this.handleControlsChange)
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown)
    this.canvas.removeEventListener('pointerup', this.handlePointerUp)
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.clearSelection()
    this.clearModelResources()
    this.controls.dispose()
    this.renderer.dispose()
  }

  private readonly handleControlsChange = (): void => {
    this.requestRender()
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault()
    this.callbacks.onContextLost?.()
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerDown = { x: event.clientX, y: event.clientY, button: event.button }
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const down = this.pointerDown
    this.pointerDown = null
    if (!down || down.button !== 0 || !this.robot) return
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) return
    const rect = this.canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    )
    this.raycaster.setFromCamera(pointer, this.camera)
    const hit = this.raycaster
      .intersectObject(this.robot, true)
      .find((intersection) => intersection.object.userData.isRobotMesh && intersection.object.visible)
    if (!hit) {
      this.clearSelection()
      return
    }
    const link = this.owningLink(hit.object)
    if (link) this.selectLink(link)
  }

  private readonly requestRender = (duration = 350): void => {
    this.renderUntil = Math.max(this.renderUntil, performance.now() + duration)
  }

  private readonly tick = (now: number): void => {
    if (this.disposed) return
    this.animationFrame = requestAnimationFrame(this.tick)
    if (!this.active) return
    if (this.controls.update()) this.requestRender()
    if (now < this.renderUntil) this.renderer.render(this.scene, this.camera)
  }

  private installRobot(robot: URDFRobot, fallbackName: string, failedAssets: Set<string>): ModelLoadResult {
    const previousRobot = this.robot
    const previousName = previousRobot?.robotName || null
    const previousPose = previousRobot ? this.collectPose(previousRobot) : null
    const hadRobot = Boolean(previousRobot)

    this.clearSelection()
    this.clearHelpers()
    this.removeGrid()
    if (previousRobot) {
      this.robotRoot.remove(previousRobot)
      this.disposeDetachedRobot(previousRobot)
    }
    this.materialCacheClear()

    this.robot = robot
    this.robotRoot.add(robot)
    if (previousPose && previousName && previousName === robot.robotName) {
      for (const [name, value] of previousPose) {
        if (robot.joints[name]) robot.setJointValue(name, value)
      }
    }
    robot.updateMatrixWorld(true)

    const meshStats = this.prepareMeshes(robot)
    const linkCount = Object.keys(robot.links).length
    const jointCount = Object.keys(robot.joints).length
    const joints = this.collectJointInfo(robot)
    const stats: ModelLoadStats = {
      robotName: robot.robotName || fallbackName,
      linkCount,
      jointCount,
      movableJointCount: joints.filter((joint) => joint.movable).length,
      meshCount: meshStats.meshCount,
      triangleCount: meshStats.triangles
    }

    this.layoutGround()
    this.applyToggles()
    this.robotRoot.updateMatrixWorld(true)
    const sameRobot = hadRobot && previousName === robot.robotName
    if (!sameRobot) this.fitView('iso')
    else this.requestRender(500)
    this.callbacks.onSelection?.(null)

    return { stats, joints, failedAssets: [...failedAssets] }
  }

  private prepareMeshes(robot: URDFRobot): { meshCount: number; triangles: number } {
    let meshCount = 0
    let triangles = 0
    robot.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      meshCount += 1
      mesh.userData.isRobotMesh = true
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const converted = materials.map((material) => this.shareMaterial(material))
      mesh.material = converted.length === 1 ? converted[0] : converted
      const geometry = mesh.geometry as THREE.BufferGeometry | undefined
      if (geometry) {
        const index = geometry.getIndex()
        const position = geometry.getAttribute('position')
        triangles += index ? index.count / 3 : position ? position.count / 3 : 0
      }
    })
    return { meshCount, triangles: Math.round(triangles) }
  }

  private shareMaterial(source: THREE.Material | undefined): THREE.MeshStandardMaterial {
    const cast = source as
      | (THREE.Material & {
          color?: THREE.Color
          opacity?: number
          transparent?: boolean
          map?: THREE.Texture | null
          side?: THREE.Side
        })
      | undefined
    const color = cast?.color?.getHex() ?? 0xe4ecfa
    const opacity = typeof cast?.opacity === 'number' ? cast.opacity : 1
    const transparent = Boolean(cast?.transparent) || opacity < 1
    const map = cast?.map ?? null
    const side = cast?.side ?? THREE.FrontSide
    const key = `${color}:${opacity}:${transparent ? 1 : 0}:${side}:${map?.uuid ?? 'none'}`
    const cached = this.materialCache.get(key)
    if (cached) return cached

    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.62,
      metalness: 0.08,
      transparent,
      opacity,
      depthWrite: opacity >= 1,
      side,
      map,
      wireframe: this.toggles.wireframe
    })
    this.materialCache.set(key, material)
    return material
  }

  private materialCacheClear(): void {
    for (const material of this.materialCache.values()) {
      material.map?.dispose()
      material.dispose()
    }
    this.materialCache.clear()
  }

  private disposeDetachedRobot(robot: URDFRobot): void {
    robot.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (mesh.isMesh) mesh.geometry?.dispose()
    })
  }

  private clearModelResources(): void {
    this.clearHelpers()
    this.removeGrid()
    if (this.robot) {
      this.robotRoot.remove(this.robot)
      this.disposeDetachedRobot(this.robot)
      this.robot = null
    }
    this.materialCacheClear()
  }

  private collectJointInfo(robot: URDFRobot): ModelJointInfo[] {
    return Object.values(robot.joints)
      .filter((joint) => joint.jointType !== 'fixed')
      .map((joint) => {
        const mimic = (joint as URDFMimicJoint).mimicJoint ?? null
        const [lower, upper] = jointRange(joint)
        return {
          name: joint.name || joint.urdfName || '未命名关节',
          jointType: joint.jointType,
          movable: isMovableJoint(joint),
          supported: MOVABLE_TYPES.has(joint.jointType),
          mimicJoint: mimic,
          mimicMultiplier: (joint as URDFMimicJoint).multiplier ?? 1,
          mimicOffset: (joint as URDFMimicJoint).offset ?? 0,
          lower,
          upper,
          value: joint.jointValue?.[0] ?? 0
        }
      })
  }

  private collectPose(robot: URDFRobot): Map<string, number> {
    const pose = new Map<string, number>()
    for (const joint of Object.values(robot.joints)) {
      if (isMovableJoint(joint)) pose.set(joint.name, joint.jointValue?.[0] ?? 0)
    }
    return pose
  }

  private clearHelpers(): void {
    const helpers = [...this.helpers.axes, ...this.helpers.frames]
    for (const helper of helpers) {
      helper.removeFromParent()
      helper.traverse((object) => {
        const mesh = object as THREE.Mesh
        mesh.geometry?.dispose()
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
        materials.forEach((material) => material.dispose())
      })
    }
    this.helpers.axes = []
    this.helpers.frames = []
  }

  private ensureHelpers(): void {
    const robot = this.robot
    if (!robot) return
    const length = Math.max(this.modelSize * 0.09, 0.02)
    if (this.toggles.axes && this.helpers.axes.length === 0) {
      for (const joint of Object.values(robot.joints)) {
        if (joint.jointType === 'fixed' || !joint.axis || joint.axis.lengthSq() < 1e-10) continue
        const color = joint.jointType === 'prismatic' ? 0xffffff : 0x8fb0e8
        const arrow = this.helperOnTop(
          new THREE.ArrowHelper(
            joint.axis.clone().normalize(),
            new THREE.Vector3(),
            length,
            color,
            length * 0.3,
            length * 0.15
          )
        )
        joint.add(arrow)
        this.helpers.axes.push(arrow)
      }
    }
    if (this.toggles.frames && this.helpers.frames.length === 0) {
      for (const link of Object.values(robot.links)) {
        const axes = this.helperOnTop(new THREE.AxesHelper(length * 0.7))
        link.add(axes)
        this.helpers.frames.push(axes)
      }
    }
  }

  private helperOnTop(helper: THREE.Object3D): THREE.Object3D {
    helper.renderOrder = 10
    helper.traverse((object) => {
      const mesh = object as THREE.Mesh
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
      for (const material of materials) {
        material.depthTest = false
        material.depthWrite = false
        material.transparent = true
      }
    })
    return helper
  }

  private applyToggles(): void {
    this.ensureHelpers()
    if (this.ground) this.ground.visible = this.toggles.grid
    for (const helper of this.helpers.axes) helper.visible = this.toggles.axes
    for (const helper of this.helpers.frames) helper.visible = this.toggles.frames
    if (this.robot) {
      this.robot.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (!mesh.isMesh) return
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const material of materials) {
          if (material && 'wireframe' in material) {
            ;(material as THREE.MeshStandardMaterial).wireframe = this.toggles.wireframe
          }
        }
      })
    }
    this.requestRender()
  }

  private removeGrid(): void {
    if (!this.ground) return
    this.ground.removeFromParent()
    this.ground.geometry.dispose()
    const material = this.ground.material
    if (Array.isArray(material)) material.forEach((item) => item.dispose())
    else material.dispose()
    this.ground = null
  }

  private layoutGround(): void {
    const box = this.modelBounds()
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const maxSize = Math.max(size.x, size.y, size.z, 0.05)
    this.modelSize = maxSize
    const extent = maxSize * 4
    const step = Math.pow(10, Math.floor(Math.log10(maxSize / 2)))
    const divisions = Math.min(200, Math.max(10, Math.round(extent / step)))
    const grid = new THREE.GridHelper(divisions * step, divisions, 0x2f4f85, 0x17325f)
    const material = grid.material
    if (Array.isArray(material)) {
      material.forEach((item) => {
        item.transparent = true
        item.opacity = 0.62
      })
    } else {
      material.transparent = true
      material.opacity = 0.62
    }
    grid.position.set(center.x, box.min.y - maxSize * 0.0001, center.z)
    grid.visible = this.toggles.grid
    this.ground = grid
    this.scene.add(grid)

    const target = center.clone()
    this.keyLight.target.position.copy(target)
    this.keyLight.position.copy(target).add(new THREE.Vector3(1.2, 2.5, -0.8).multiplyScalar(maxSize))
    this.fillLight.position.copy(target).add(new THREE.Vector3(-1.5, 1, 1.2).multiplyScalar(maxSize))
  }

  private modelBounds(): THREE.Box3 {
    const box = new THREE.Box3()
    const robot = this.robot
    if (robot) {
      this.robotRoot.updateMatrixWorld(true)
      robot.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (mesh.isMesh && mesh.userData.isRobotMesh) box.expandByObject(mesh)
      })
      if (box.isEmpty()) box.setFromObject(robot)
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5))
    return box
  }

  private fitView(view: ModelViewName | null): void {
    const box = this.modelBounds()
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) sphere.radius = 0.5
    const direction = view
      ? VIEW_DIRECTIONS[view].clone().normalize()
      : this.camera.position.clone().sub(this.controls.target).normalize()
    const fov = THREE.MathUtils.degToRad(this.camera.fov)
    const fitFov = this.camera.aspect < 1 ? 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect) : fov
    const distance = (sphere.radius / Math.max(Math.sin(fitFov / 2), 0.08)) * 1.22
    this.controls.target.copy(sphere.center).add(new THREE.Vector3(0, sphere.radius * 0.06, 0))
    this.camera.position.copy(sphere.center).addScaledVector(direction, distance)
    this.camera.near = Math.max(distance / 1000, 0.001)
    this.camera.far = distance * 50
    this.camera.updateProjectionMatrix()
    this.controls.update()
    this.requestRender(500)
  }

  private selectLink(link: URDFLink): void {
    this.clearSelection()
    const robot = this.robot
    if (!robot) return
    this.selectedLink = link
    link.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh || !mesh.userData.isRobotMesh || this.owningLink(mesh) !== link) return
      const base = mesh.material
      const convert = (material: THREE.Material): THREE.Material => {
        const highlight = material.clone()
        if ('emissive' in highlight) {
          ;(highlight as THREE.MeshStandardMaterial).emissive.setHex(0x5b85d0)
          ;(highlight as THREE.MeshStandardMaterial).emissiveIntensity = 0.55
        }
        if ('wireframe' in highlight) {
          ;(highlight as THREE.MeshStandardMaterial).wireframe = this.toggles.wireframe
        }
        return highlight
      }
      mesh.userData.baseMaterial = base
      const highlight = Array.isArray(base) ? base.map(convert) : convert(base)
      mesh.material = highlight
      this.highlighted.push({ mesh, base, highlight })
    })

    const joint = this.drivingJoint(link)
    this.callbacks.onSelection?.({
      linkName: link.name || link.urdfName || '未命名连杆',
      jointName: joint?.name || joint?.urdfName || null
    })
    this.requestRender()
  }

  private owningLink(object: THREE.Object3D): URDFLink | null {
    let current: THREE.Object3D | null = object
    while (current && !(current as URDFLink).isURDFLink) current = current.parent
    return (current as URDFLink | null) ?? null
  }

  private drivingJoint(link: URDFLink): URDFJoint | null {
    let current: THREE.Object3D | null = link.parent
    while (current && current !== this.robot) {
      const joint = current as URDFJoint
      if (joint.isURDFJoint && isMovableJoint(joint)) return joint
      current = current.parent
    }
    return null
  }

  private async loadMeshObject(
    url: string,
    manager: THREE.LoadingManager,
    material: THREE.Material
  ): Promise<THREE.Object3D> {
    const clean = url.split(/[?#]/)[0].toLowerCase()
    if (clean.endsWith('.stl')) {
      const geometry = await new STLLoader(manager).loadAsync(url)
      if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals()
      return new THREE.Mesh(geometry, material)
    }
    if (clean.endsWith('.dae')) {
      const collada = await new ColladaLoader(manager).loadAsync(url)
      if (!collada?.scene) throw new Error('Collada 文件没有可显示的场景')
      return collada.scene
    }
    if (clean.endsWith('.obj')) {
      const group = await new OBJLoader(manager).loadAsync(url)
      group.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (mesh.isMesh) mesh.material = material
      })
      return group
    }
    throw new Error(`不支持的网格格式：${url}`)
  }
}
