import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const standard = (color, roughness = 0.64) =>
  new MeshStandardMaterial({ color, roughness, metalness: 0.08 });

function place(parent, geometry, material, x = 0, y = 0, z = 0) {
  const object = new Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function block(parent, material, size, position, radius = 0) {
  const geometry = radius
    ? new RoundedBoxGeometry(...size, 2, radius)
    : new BoxGeometry(...size);
  return place(parent, geometry, material, ...position);
}

function paint(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"));
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}

function display(parent, width, height, position, map) {
  return place(
    parent,
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ map, toneMapped: false }),
    ...position,
  );
}

function lettering(context, value, x, y, size, color, weight = 650) {
  context.fillStyle = color;
  context.font = `${weight} ${size}px system-ui, sans-serif`;
  context.fillText(value, x, y);
}

export function makeGroundShadow() {
  const map = paint(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 6, 64, 64, 64);
    gradient.addColorStop(0, "#21395761");
    gradient.addColorStop(0.45, "#21395737");
    gradient.addColorStop(1, "#21395700");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
  return new MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}

export function makeSoftware(root) {
  const ink = standard("#15355b");
  const aluminum = standard("#a5b7cf", 0.42);
  const blue = standard("#557fb7");
  const dashboard = new Group();
  dashboard.position.set(-0.13, 0.91, 0.16);
  root.add(dashboard);

  block(root, aluminum, [2.35, 0.17, 1.39], [0, -0.66, 0], 0.07);
  block(root, blue, [0.53, 0.84, 0.43], [0, -0.18, -0.13], 0.08);
  const customer = block(
    root,
    blue,
    [2.62, 1.66, 0.16],
    [0.39, 0.93, -0.42],
    0.08,
  );
  const app = block(
    root,
    aluminum,
    [2.69, 1.7, 0.14],
    [-0.19, 1.1, -0.65],
    0.065,
  );
  block(dashboard, ink, [3.07, 1.86, 0.29], [0, 0, 0], 0.115);

  const states = [0, 1, 2, 3].map((completed) => {
    const texture = paint(512, 304, (context) => {
      context.fillStyle = "#f5f8fd";
      context.fillRect(0, 0, 512, 304);
      context.fillStyle = "#163962";
      context.fillRect(0, 0, 512, 58);
      lettering(context, "IdeaERP", 21, 39, 27, "#fff");
      lettering(context, "Order #1042", 330, 37, 23, "#dcecff", 550);
      for (const [index, label] of [
        "Order received",
        "Stock reserved",
        "Invoice ready",
      ].entries()) {
        const y = 73 + index * 59;
        const done = index < completed;
        context.fillStyle = "#e6edf7";
        context.fillRect(19, y, 474, 48);
        lettering(context, label, 34, y + 32, 24, "#24456a");
        context.beginPath();
        context.arc(450, y + 24, 14, 0, Math.PI * 2);
        context.fillStyle = done ? "#2f8f71" : "#aebdd4";
        context.fill();
        if (done) lettering(context, "✓", 440, y + 31, 19, "white", 750);
      }
      lettering(
        context,
        "ERP  /  CRM  /  Business apps",
        24,
        281,
        21,
        "#456383",
      );
    });
    return display(dashboard, 2.82, 1.59, [0, 0, 0.15], texture);
  });

  return (seconds) => {
    const t = seconds % 7.5;
    const completed = t < 0.8 ? 0 : t < 1.6 ? 1 : t < 2.4 ? 2 : 3;
    states.forEach((screen, index) => {
      screen.visible = index === completed;
    });
    root.rotation.y = -0.19 + 0.21 * Math.sin(seconds * 0.83);
    customer.position.x = 0.4 + 0.63 * Math.sin(Math.PI * Math.min(1, t / 5.4));
    app.position.y = 1.12 + 0.27 * Math.sin(Math.PI * Math.min(1, t / 5.4));
  };
}

function circuit(parent, material, points) {
  const direction = new Vector3();
  const center = new Vector3();
  const vertical = new Vector3(0, 1, 0);
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1];
    const end = points[index];
    direction.subVectors(end, start);
    center.addVectors(start, end).multiplyScalar(0.5);
    const segment = place(
      parent,
      new CylinderGeometry(0.037, 0.037, direction.length(), 8),
      material,
      center.x,
      center.y,
      center.z,
    );
    segment.quaternion.setFromUnitVectors(vertical, direction.normalize());
  }
}

export function makeAutomation(root) {
  const housing = standard("#384472");
  const deck = standard("#7181a8");
  const track = standard("#bbd0e9");
  const nodes = standard("#505f91");
  const active = new MeshBasicMaterial({ color: "#ffad4d" });
  block(root, housing, [4.62, 0.31, 2.94], [0, -0.64, 0], 0.14);
  block(root, deck, [4.48, 0.11, 2.8], [0, -0.45, 0], 0.055);
  const input = new Vector3(-1.48, -0.36, 0);
  const hub = new Vector3(-0.05, -0.36, 0);
  const apps = new Vector3(1.49, -0.36, -0.74);
  const voice = new Vector3(1.49, -0.36, 0.74);
  const join = new Vector3(0.87, -0.36, 0);
  circuit(root, track, [input, hub, join]);
  circuit(root, track, [join, new Vector3(join.x, join.y, apps.z), apps]);
  circuit(root, track, [join, new Vector3(join.x, join.y, voice.z), voice]);

  const modules = [
    [input, "INPUT", "#e5edf8", "#283957"],
    [hub, "AI", "#273a67", "#f1f7ff"],
    [apps, "APPS", "#dee8f5", "#344168"],
    [voice, "VOICE", "#e4e6f6", "#344168"],
  ].map(([position, text, paper, ink], index) => {
    const unit = new Group();
    unit.position.set(position.x, -0.19, position.z);
    const width = index === 1 ? 1.24 : 1.03;
    block(
      unit,
      index === 1 ? housing : nodes,
      [width, 0.32, 0.79],
      [0, 0, 0],
      0.08,
    );
    const plate = display(
      unit,
      width - 0.13,
      0.62,
      [0, 0.162, 0],
      paint(256, 152, (context) => {
        context.fillStyle = paper;
        context.fillRect(0, 0, 256, 152);
        context.textAlign = "center";
        lettering(context, text, 128, 95, text === "AI" ? 75 : 46, ink, 800);
      }),
    );
    plate.rotation.x = -Math.PI / 2;
    root.add(unit);
    return unit;
  });

  for (let i = 0; i < 8; i++) {
    const z = -1.15 + i * 0.33;
    block(root, track, [0.14, 0.045, 0.08], [-2.11, -0.374, z]);
  }
  const packets = Array.from({ length: 3 }, () =>
    place(root, new SphereGeometry(0.096, 10, 8), active),
  );
  return (seconds) => {
    const time = seconds % 6.9;
    root.rotation.y = 0.2 + 0.18 * Math.sin(seconds * 0.72);
    modules[1].position.y =
      -0.19 + 0.24 * Math.max(0, 1 - Math.abs(time - 2.45) / 0.95);
    packets[0].visible = time < 2.2;
    packets[0].position.lerpVectors(input, hub, Math.min(1, time / 2.2));
    for (const [index, endpoint] of [apps, voice].entries()) {
      const packet = packets[index + 1];
      const phase = (time - 2.5 - index * 0.37) / 2;
      packet.visible = phase > 0 && phase < 1;
      packet.position.set(
        phase < 0.65
          ? join.x
          : join.x + ((endpoint.x - join.x) * (phase - 0.65)) / 0.35,
        join.y + 0.033,
        endpoint.z * Math.min(1, phase / 0.65),
      );
    }
  };
}

export function makeHardware(root) {
  const shell = standard("#24485b");
  const edge = standard("#9aafbb", 0.46);
  const board = standard("#3e766f");
  const bronze = standard("#ba8b4b");
  const light = new MeshBasicMaterial({ color: "#9be8be" });
  block(root, edge, [1.83, 0.17, 1.08], [-0.78, -0.64, -0.22], 0.07);
  block(root, shell, [0.43, 0.71, 0.43], [-0.79, -0.32, -0.23], 0.08);
  const terminal = new Group();
  root.add(terminal);
  terminal.position.set(-0.82, 0.72, -0.24);
  terminal.rotation.x = -0.1;
  block(terminal, shell, [2.39, 1.54, 0.3], [0, 0, 0], 0.11);
  display(
    terminal,
    2.18,
    1.29,
    [0, 0, 0.154],
    paint(448, 264, (context) => {
      context.fillStyle = "#142e42";
      context.fillRect(0, 0, 448, 264);
      lettering(context, "POS checkout", 25, 46, 30, "#c8deee");
      lettering(context, "₹480", 25, 143, 73, "#f5fbff");
      lettering(context, "Sale recorded", 25, 210, 31, "#a4dbc1");
    }),
  );
  block(root, shell, [1.26, 0.9, 1.16], [1.34, -0.23, 0.15], 0.13);
  block(root, edge, [1.13, 0.18, 1.02], [1.34, 0.26, 0.15], 0.065);
  block(root, shell, [0.88, 0.047, 0.12], [1.34, 0.36, 0.19], 0.02);

  const receipt = display(
    root,
    0.71,
    1.08,
    [1.34, 0.36, 0.19],
    paint(156, 236, (context) => {
      context.fillStyle = "#fff7e8";
      context.fillRect(0, 0, 156, 236);
      lettering(context, "RECEIPT", 25, 43, 20, "#243e50", 750);
      for (let y = 64; y < 119; y += 15) {
        context.fillStyle = "#8fa0aa";
        context.fillRect(25, y, 104, 3);
      }
      lettering(context, "₹480", 25, 167, 28, "#243e50");
    }),
  );
  receipt.geometry.translate(0, 0.54, 0);
  receipt.rotation.x = -0.17;

  const firmware = new Group();
  firmware.position.set(-0.05, -0.55, 0.94);
  root.add(firmware);
  block(firmware, board, [1.34, 0.14, 0.67], [0, 0, 0], 0.061);
  block(firmware, shell, [0.47, 0.19, 0.42], [-0.17, 0.1, 0], 0.038);
  for (let index = 0; index < 4; index++) {
    const x = -0.33 + index * 0.103;
    for (const z of [-0.25, 0.25]) {
      block(firmware, bronze, [0.047, 0.03, 0.105], [x, 0.077, z]);
    }
  }
  block(firmware, light, [0.13, 0.08, 0.14], [0.44, 0.09, 0], 0.027);
  return (seconds) => {
    const t = seconds % 7.2;
    root.rotation.y = -0.25 + 0.22 * Math.sin(seconds * 0.73);
    const length =
      t < 2.8 ? Math.min(1, t / 2.4) : t < 6.5 ? 1 : (7.2 - t) / 0.7;
    receipt.scale.y = Math.max(0.035, length);
    light.color.set(t % 2.3 < 1.1 ? "#a4efbb" : "#417461");
  };
}

export function makeFabrication(root) {
  const frame = standard("#4e5f73");
  const silver = standard("#a7b4c2", 0.38);
  const bed = standard("#596b79");
  const warm = standard("#f1a052", 0.69);
  const layerEdge = standard("#d98640", 0.76);
  const base = new Group();
  root.add(base);
  block(root, frame, [3.8, 0.22, 2.75], [0, -0.67, 0], 0.105);
  for (const x of [-1.62, 1.62]) {
    block(root, frame, [0.22, 2.17, 0.31], [x, 0.48, -0.85], 0.06);
    block(root, silver, [0.09, 1.93, 0.11], [x, 0.48, -0.67], 0.025);
  }
  block(root, frame, [3.47, 0.23, 0.31], [0, 1.59, -0.86], 0.065);
  block(base, bed, [2.84, 0.13, 1.89], [0, -0.48, 0.07], 0.045);
  block(base, silver, [2.73, 0.028, 1.78], [0, -0.404, 0.07], 0.012);

  const gantry = new Group();
  root.add(gantry);
  block(gantry, silver, [3.24, 0.16, 0.17], [0, 0, -0.68], 0.035);
  const head = new Group();
  gantry.add(head);
  block(head, frame, [0.55, 0.45, 0.55], [0, -0.05, -0.46], 0.07);
  block(head, bed, [0.38, 0.17, 0.34], [0, -0.31, -0.33], 0.033);
  place(
    head,
    new CylinderGeometry(0.091, 0.043, 0.21, 10),
    warm,
    0,
    -0.47,
    -0.32,
  );

  const profile = new Shape();
  profile.moveTo(-0.97, -0.53);
  profile.lineTo(1.01, -0.53);
  profile.lineTo(1.01, -0.12);
  profile.lineTo(-0.49, -0.12);
  profile.lineTo(-0.49, 0.58);
  profile.lineTo(-0.97, 0.58);
  profile.closePath();
  const layer = new ExtrudeGeometry(profile, {
    depth: 0.056,
    steps: 1,
    bevelEnabled: false,
  });
  layer.rotateX(-Math.PI / 2);
  const slices = Array.from({ length: 15 }, (_, index) =>
    place(
      base,
      layer,
      index % 3 === 1 ? layerEdge : warm,
      0,
      -0.387 + index * 0.055,
      0.05,
    ),
  );

  return (seconds) => {
    const t = seconds % 8.1;
    const progress = t < 0.4 ? 0 : Math.min(1, (t - 0.4) / 5.6);
    const layerCount = Math.floor(progress * slices.length);
    slices.forEach((slice, index) => {
      slice.visible = index < layerCount;
    });
    gantry.position.y = 0.2 + progress * 0.84;
    const pass = Math.sin(progress * Math.PI * 11);
    head.position.x = 0.73 * pass;
    base.position.z = 0.24 * Math.sin(progress * Math.PI * 6);
    root.rotation.y = 0.24 + 0.16 * Math.sin(seconds * 0.67);
  };
}
