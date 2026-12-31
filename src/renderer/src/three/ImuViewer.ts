import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export interface ImuViewerCallbacks {
  onContextLost?: () => void
}

const AXIS_LENGTH = 0.95

/**
 * Small three.js scene for the IMU debug page: a box with body axes that follows
 * the attitude quaternion read from the robot. Z is up, matching the IMU frame
 * (x forward, y left, z up). No device or IPC access happens from this class.
 */
export class ImuViewer {
  private readonly canvas: HTMLCanvasElement
  private readonly container: HTMLElement
  private readonly callbacks: ImuViewerCallbacks
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly body = new THREE.Group()
  private readonly sensor = new THREE.Group()
  private readonly resizeObserver: ResizeObserver
  private disposed = false

  constructor(canvas: HTMLCanvasElement, container: HTMLElement, callbacks: ImuViewerCallbacks = {}) {
    this.canvas = canvas
    this.container = container
    this.callbacks = callbacks

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.setClearColor(0x000000, 0)

    // The IMU frame is Z-up, so the camera and the controls use Z as up.
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50)
    this.camera.up.set(0, 0, 1)
    this.camera.position.set(2.3, -2.3, 1.6)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.target.set(0, 0, 0)
    this.controls.enableDamping = false
    this.controls.enablePan = false
    this.controls.minDistance = 1.6
    this.controls.maxDistance = 6
    this.controls.addEventListener('change', this.render)

    this.scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x1f3a6b, 1.6))
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2)
    keyLight.position.set(2, -3, 4)
    this.scene.add(keyLight)

    // Fixed reference: a grid on the XY plane below the IMU.
    const grid = new THREE.GridHelper(4, 8, 0x5b85d0, 0x1f3a6b)
    grid.rotation.x = Math.PI / 2
    grid.position.z = -0.7
    this.scene.add(grid)

    const geometry = new THREE.BoxGeometry(1, 0.7, 0.22)
    const material = new THREE.MeshStandardMaterial({
      color: 0x0a3c96,
      metalness: 0.15,
      roughness: 0.55
    })
    this.sensor.add(new THREE.Mesh(geometry, material))
    this.sensor.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry),
        new THREE.LineBasicMaterial({ color: 0xe4ecfa })
      )
    )
    this.body.add(this.sensor)
    const origin = new THREE.Vector3(0, 0, 0)
    this.body.add(
      new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), origin, AXIS_LENGTH, 0xff5a5a, 0.18, 0.09),
      new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), origin, AXIS_LENGTH, 0x3ddc84, 0.18, 0.09),
      new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), origin, AXIS_LENGTH, 0x5aa2ff, 0.18, 0.09)
    )
    this.scene.add(this.body)

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost)
    this.resizeObserver = new ResizeObserver(() => this.refreshViewport())
    this.resizeObserver.observe(this.container)

    this.controls.update()
    this.refreshViewport()
  }

  /** Attitude quaternion as w, x, y, z; ignored when it is not a usable rotation. */
  setQuaternion(quat: number[]): void {
    if (this.disposed || quat.length < 4) return
    const [w, x, y, z] = quat.slice(0, 4).map(Number)
    if (![w, x, y, z].every((value) => Number.isFinite(value))) return
    const norm = Math.hypot(w, x, y, z)
    if (norm < 1e-6) return
    this.body.quaternion.set(x / norm, y / norm, z / norm, w / norm)
    this.render()
  }

  /**
   * Mounting rotation (IMU → body, row-major 3x3). The axes show the body
   * frame; the box keeps the IMU's physical orientation inside it.
   */
  setMounting(mounting: number[]): void {
    if (this.disposed) return
    const usable =
      mounting.length === 9 && mounting.every((value) => Number.isFinite(value))
    if (!usable) {
      this.sensor.quaternion.identity()
    } else {
      const matrix = new THREE.Matrix4().set(
        mounting[0], mounting[1], mounting[2], 0,
        mounting[3], mounting[4], mounting[5], 0,
        mounting[6], mounting[7], mounting[8], 0,
        0, 0, 0, 1
      )
      this.sensor.quaternion.setFromRotationMatrix(matrix)
    }
    this.render()
  }

  refreshViewport(): void {
    if (this.disposed) return
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    if (width <= 0 || height <= 0) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.render()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.resizeObserver.disconnect()
    this.controls.removeEventListener('change', this.render)
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.controls.dispose()
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh
      mesh.geometry?.dispose?.()
      const material = mesh.material
      if (Array.isArray(material)) material.forEach((item) => item.dispose())
      else material?.dispose?.()
    })
    this.renderer.dispose()
  }

  private readonly render = (): void => {
    if (this.disposed) return
    this.renderer.render(this.scene, this.camera)
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault()
    this.callbacks.onContextLost?.()
  }
}
