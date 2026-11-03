import * as THREE from "three";
import { OrbitControls } from "./vendor/three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "./vendor/three/addons/loaders/GLTFLoader.js";
import { PLYLoader } from "./vendor/three/addons/loaders/PLYLoader.js";
import { RoomEnvironment } from "./vendor/three/addons/environments/RoomEnvironment.js";
export async function createAssetView(container, bytes, name) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#1d2d3a");
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000),
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.append(renderer.domElement);
  const pm = new THREE.PMREMGenerator(renderer),
    room = new RoomEnvironment(),
    env = pm.fromScene(room, 0.04);
  scene.environment = env.texture;
  room.dispose();
  pm.dispose();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x647280, 2));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(4, 8, 5);
  scene.add(light);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  let object, spark;
  try {
    const ext = name.split(".").at(-1).toLowerCase();
    if (ext === "glb")
      object = (await new GLTFLoader().parseAsync(bytes, "")).scene;
    else if (
      ext === "splat" ||
      (ext === "ply" &&
        new TextDecoder().decode(bytes.slice(0, 10000)).includes("scale_0"))
    ) {
      const mod = await import("./vendor/spark/spark.module.js");
      spark = new mod.SparkRenderer({ renderer });
      scene.add(spark);
      object = new mod.SplatMesh({
        fileBytes: new Uint8Array(bytes),
        fileName: name,
      });
      let timer;
      try {
        await Promise.race([
          object.initialized,
          new Promise((_, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  Error("高斯文件加载超过 20 秒，请检查文件格式后重新选择。"),
                ),
              20000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    } else if (ext === "ply") {
      const geometry = new PLYLoader().parse(bytes);
      object = new THREE.Points(
        geometry,
        new THREE.PointsMaterial({
          size: 0.018,
          vertexColors: geometry.hasAttribute("color"),
          color: 0xd2dde5,
        }),
      );
    } else
      throw Error("JSON 文件请下载后检查，三维预览支持 GLB、PLY 和 SPLAT。");
    scene.add(object);
    const bounds =
      object.getBoundingBox?.() || new THREE.Box3().setFromObject(object);
    const center = bounds.getCenter(new THREE.Vector3()),
      size = bounds.getSize(new THREE.Vector3()),
      extent = Math.max(...size.toArray());
    if (!Number.isFinite(extent) || extent <= 0)
      throw Error("模型没有可显示的有限几何范围");
    controls.target.copy(center);
    camera.position
      .copy(center)
      .add(new THREE.Vector3(extent, extent * 0.7, extent * 1.2));
    camera.far = Math.max(100, extent * 20);
    camera.updateProjectionMatrix();
    const resize = () => {
      const w = container.clientWidth,
        h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });
    return {
      info: {
        size: size.toArray(),
        center: center.toArray(),
        units: "asset-native; calibration unknown",
        type: ext,
      },
      snapshot: () => {
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL("image/png");
      },
      dispose: () => {
        renderer.setAnimationLoop(null);
        observer.disconnect();
        controls.dispose();
        object.dispose?.();
        scene.traverse((o) => {
          o.geometry?.dispose();
          for (const m of Array.isArray(o.material) ? o.material : [o.material])
            m?.dispose();
        });
        spark?.dispose?.();
        env.dispose();
        renderer.dispose();
        container.replaceChildren();
      },
    };
  } catch (e) {
    renderer.setAnimationLoop(null);
    controls.dispose();
    object?.dispose?.();
    spark?.dispose?.();
    scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        m?.dispose();
    });
    env.dispose();
    renderer.dispose();
    container.replaceChildren();
    throw e;
  }
}
