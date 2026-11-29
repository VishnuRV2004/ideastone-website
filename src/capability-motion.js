import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from "three";
import {
  makeAutomation,
  makeFabrication,
  makeGroundShadow,
  makeHardware,
  makeSoftware,
} from "./capability-models";

const modelBuilders = {
  software: { create: makeSoftware, height: 4.15, lookAt: 0.68, offset: 1.7 },
  ai: {
    create: makeAutomation,
    height: 4.25,
    lookAt: -0.19,
    elevation: 5,
    offset: 2.9,
  },
  devices: { create: makeHardware, height: 3.9, lookAt: 0.35, offset: 0.7 },
  fabrication: {
    create: makeFabrication,
    height: 3.94,
    lookAt: 0.43,
    offset: 2.8,
  },
};

function createView(tile, shadowMaterial) {
  const {
    create,
    height,
    lookAt,
    elevation = 3.55,
    offset,
  } = modelBuilders[tile.dataset.capability];
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  camera.position.set(4.5, lookAt + elevation, 7.4);
  camera.lookAt(0, lookAt, 0);

  const fill = new HemisphereLight("#f3f7ff", "#b4bfd1", 1.72);
  const key = new DirectionalLight("#fff5eb", 2.4);
  key.position.set(-3, 6, 5);
  const rim = new DirectionalLight("#d9ecff", 1.08);
  rim.position.set(3, 4, -4);
  scene.add(fill, key, rim);

  const root = new Group();
  const floor = new Mesh(new PlaneGeometry(6, 4.8), shadowMaterial);
  floor.position.y = -0.805;
  floor.rotation.x = -Math.PI / 2;
  scene.add(root, floor);

  const move = create(root);
  return { tile, scene, camera, height, offset, move, frame: null };
}

export function mountCapabilityMotion(mosaic, canvas, onAvailability) {
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    depth: true,
    powerPreference: "low-power",
  });
  if (!context || context.isContextLost()) return null;

  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.autoClear = false;
  renderer.toneMapping = ACESFilmicToneMapping;
  const shadow = makeGroundShadow();
  const views = [...mosaic.querySelectorAll(".cap-art")].map((tile) =>
    createView(tile, shadow),
  );
  let request = 0;
  let running = false;
  let lost = false;
  let lastTime = 0;
  let elapsed = 0;

  function render() {
    if (lost) return;
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const view of views) {
      if (!view.frame) continue;
      const { x, y, width, height } = view.frame;
      view.move(elapsed + view.offset);
      renderer.setViewport(x, y, width, height);
      renderer.setScissor(x, y, width, height);
      renderer.render(view.scene, view.camera);
    }
  }

  function layout() {
    const { clientWidth: width, clientHeight: height } = mosaic;
    if (!width || !height || lost) return;
    renderer.setSize(width, height, false);
    for (const view of views) {
      const tileWidth = view.tile.offsetWidth;
      const tileHeight = view.tile.offsetHeight;
      if (!tileWidth || !tileHeight) {
        view.frame = null;
        continue;
      }
      view.frame = {
        x: view.tile.offsetLeft,
        y: height - view.tile.offsetTop - tileHeight,
        width: tileWidth,
        height: tileHeight,
      };
      const halfHeight = view.height / 2;
      const halfWidth = halfHeight * (tileWidth / tileHeight);
      Object.assign(view.camera, {
        left: -halfWidth,
        right: halfWidth,
        top: halfHeight,
        bottom: -halfHeight,
      });
      view.camera.updateProjectionMatrix();
    }
    render();
  }

  function tick(now) {
    request = 0;
    if (!running || lost) return;
    if (!lastTime || now - lastTime >= 14) {
      if (lastTime) elapsed += Math.min(50, now - lastTime) / 1000;
      lastTime = now;
      render();
    }
    request = requestAnimationFrame(tick);
  }

  function setRunning(next) {
    if (running === next) return;
    running = next;
    lastTime = 0;
    if (request) cancelAnimationFrame(request);
    request = running && !lost ? requestAnimationFrame(tick) : 0;
  }

  function handleLoss(event) {
    event.preventDefault();
    lost = true;
    setRunning(false);
    onAvailability(false);
  }

  function handleRestore() {
    lost = false;
    layout();
    onAvailability(true);
  }

  const resize = new ResizeObserver(layout);
  resize.observe(mosaic);
  canvas.addEventListener("webglcontextlost", handleLoss);
  canvas.addEventListener("webglcontextrestored", handleRestore);
  layout();
  return {
    setRunning,
    dispose() {
      setRunning(false);
      resize.disconnect();
      canvas.removeEventListener("webglcontextlost", handleLoss);
      canvas.removeEventListener("webglcontextrestored", handleRestore);
      const resources = new Set();
      for (const { scene } of views) {
        scene.traverse(({ geometry, material }) => {
          if (geometry) resources.add(geometry);
          if (material) resources.add(material);
          if (material?.map) resources.add(material.map);
        });
      }
      resources.forEach((resource) => resource.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
