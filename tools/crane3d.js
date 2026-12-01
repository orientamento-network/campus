// Campus · gru 3D della home (three.js). Espone window.Crane3D.start(container, opzioni)
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, BoxGeometry, CylinderGeometry,
  MeshStandardMaterial, MeshBasicMaterial, ShadowMaterial, PlaneGeometry, HemisphereLight, DirectionalLight, AmbientLight,
  Object3D, Vector3, Vector2, Quaternion, Matrix4, Raycaster, Plane, BufferGeometry, Float32BufferAttribute, Line, LineSegments, LineBasicMaterial,
  PCFSoftShadowMap, SRGBColorSpace, Color,
} from 'three';

const RED = 0xc42424, DARK = 0x2f2f33, YEL = 0xf4b000, STEEL = 0x8d8f93, CONC = 0xb9b6b0;

function members(list, w, mat) {
  // list: [[a,b],...] con a,b Vector3; crea travi sottili come istanze di un box allineato a→b
  const geo = new BoxGeometry(1, 1, 1);
  const im = new InstancedMesh(geo, mat, list.length);
  const o = new Object3D(), up = new Vector3(0, 1, 0);
  list.forEach(([a, b, ww], i) => {
    const d = new Vector3().subVectors(b, a), len = d.length();
    o.position.copy(a).addScaledVector(d, .5);
    o.quaternion.setFromUnitVectors(up, d.normalize());
    const t = ww || w;
    o.scale.set(t, len, t);
    o.updateMatrix(); im.setMatrixAt(i, o.matrix);
  });
  im.castShadow = true; im.receiveShadow = true;
  return im;
}
const V = (x, y, z) => new Vector3(x, y, z);

function buildCrane() {
  const red = new MeshStandardMaterial({ color: RED, metalness: .35, roughness: .5 });
  const dark = new MeshStandardMaterial({ color: DARK, metalness: .3, roughness: .6 });
  const yel = new MeshStandardMaterial({ color: YEL, metalness: .15, roughness: .45 });
  const steel = new MeshStandardMaterial({ color: STEEL, metalness: .6, roughness: .35 });
  const conc = new MeshStandardMaterial({ color: CONC, metalness: 0, roughness: .9 });
  const glass = new MeshStandardMaterial({ color: 0x9fd0e6, metalness: .2, roughness: .1, emissive: 0x2a4a58, emissiveIntensity: .25 });

  const crane = new Group();
  const H = 30, S = 1.7, h = S / 2, seg = 1.7;
  // Base: plinto e zavorre
  const base = new Mesh(new BoxGeometry(5, .8, 5), conc); base.position.y = .4; base.castShadow = base.receiveShadow = true; crane.add(base);
  [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([x, z]) => { const b = new Mesh(new BoxGeometry(1.2, .7, 1.2), conc); b.position.set(x, 1.15, z); b.castShadow = true; crane.add(b); });
  // Torre a traliccio
  const M = [];
  const c = [[-h, -h], [h, -h], [h, h], [-h, h]];
  c.forEach(([x, z]) => M.push([V(x, .8, z), V(x, H, z), .16]));
  for (let y = .8; y < H - .01; y += seg) {
    const y2 = Math.min(H, y + seg);
    for (let k = 0; k < 4; k++) {
      const [x1, z1] = c[k], [x2, z2] = c[(k + 1) % 4];
      M.push([V(x1, y, z1), V(x2, y, z2), .08]);
      M.push([V(x1, y, z1), V(x2, y2, z2), .07]);
    }
  }
  crane.add(members(M, .08, red));

  // Parte rotante
  const slew = new Group(); slew.position.y = H; crane.add(slew);
  const tt = new Mesh(new CylinderGeometry(1.3, 1.3, .6, 24), dark); tt.position.y = .3; tt.castShadow = true; slew.add(tt);
  // Cabina
  const cab = new Group(); cab.position.set(-1.1, .1, 1.55); slew.add(cab);
  const cb = new Mesh(new BoxGeometry(1.6, 1.6, 1.3), yel); cb.position.y = .8; cb.castShadow = true; cab.add(cb);
  const win = new Mesh(new BoxGeometry(1.1, .8, .05), glass); win.position.set(0, 1, .66); cab.add(win);
  const win2 = new Mesh(new BoxGeometry(.05, .8, .9), glass); win2.position.set(-.81, 1, 0); cab.add(win2);
  // Testa a piramide
  const J = [], top = V(0, 5.2, 0);
  [[-h, -h], [h, -h], [h, h], [-h, h]].forEach(([x, z]) => J.push([V(x, .6, z), top, .14]));
  for (let y = 1.6; y < 5; y += 1.2) { const f = 1 - (y - .6) / 4.6, s2 = h * f; J.push([V(-s2, y, -s2), V(s2, y, -s2), .06], [V(s2, y, -s2), V(s2, y, s2), .06], [V(s2, y, s2), V(-s2, y, s2), .06], [V(-s2, y, s2), V(-s2, y, -s2), .06]); }
  // Braccio (verso -X): sezione triangolare
  const L = 26, by = .6, ty = 2.0, w2 = .7;
  J.push([V(0, by, -w2), V(-L, by, -w2), .13], [V(0, by, w2), V(-L, by, w2), .13], [V(0, ty, 0), V(-L + .6, ty, 0), .12]);
  for (let x = 0; x > -L + .01; x -= 1.6) {
    const x2 = Math.max(-L, x - 1.6), xm = (x + x2) / 2;
    J.push([V(x, by, -w2), V(x, by, w2), .06]);
    J.push([V(x, by, -w2), V(xm, ty, 0), .05], [V(xm, ty, 0), V(x2, by, -w2), .05]);
    J.push([V(x, by, w2), V(xm, ty, 0), .05], [V(xm, ty, 0), V(x2, by, w2), .05]);
  }
  J.push([V(-L, by, -w2), V(-L + .6, ty, 0), .06], [V(-L, by, w2), V(-L + .6, ty, 0), .06], [V(-L, by, -w2), V(-L, by, w2), .08]);
  // Controbraccio (verso +X)
  const CL = 9.5;
  J.push([V(0, by, -w2), V(CL, by, -w2), .14], [V(0, by, w2), V(CL, by, w2), .14]);
  for (let x = 0; x < CL + .01; x += 1.6) J.push([V(x, by, -w2), V(x, by, w2), .07]);
  for (let x = 0; x < CL - 1; x += 1.6) J.push([V(x, by, -w2), V(x + 1.6, by, w2), .05]);
  slew.add(members(J, .06, red));
  // Tiranti
  const T = [[top, V(-L * .45, ty, 0)], [top, V(-L * .8, ty, 0)], [top, V(CL - .5, by, -w2)], [top, V(CL - .5, by, w2)]];
  slew.add(members(T.map(([a, b]) => [a, b, .045]), .045, steel));
  // Passerella del controbraccio e contrappesi
  const deck = new Mesh(new BoxGeometry(CL - 2.5, .08, 1.3), steel); deck.position.set((CL - 2.5) / 2, by + .05, 0); deck.receiveShadow = true; slew.add(deck);
  for (let i = 0; i < 4; i++) { const cw = new Mesh(new BoxGeometry(.55, 2.2, 1.6), conc); cw.position.set(CL - 2.4 + i * .6, by - .7, 0); cw.castShadow = true; slew.add(cw); }
  const winch = new Mesh(new BoxGeometry(1.4, .8, 1), dark); winch.position.set(CL - 4.6, by + .5, 0); winch.castShadow = true; slew.add(winch);

  // Carrello
  const trolley = new Group(); trolley.position.set(-12, by - .05, 0); slew.add(trolley);
  const tb = new Mesh(new BoxGeometry(1.4, .35, 1.6), dark); tb.position.y = -.2; tb.castShadow = true; trolley.add(tb);
  [[-.5, -.85], [.5, -.85], [-.5, .85], [.5, .85]].forEach(([x, z]) => { const wh = new Mesh(new CylinderGeometry(.16, .16, .1, 12), steel); wh.rotation.x = Math.PI / 2; wh.position.set(x, .02, z); trolley.add(wh); });

  // Gancio e carico (nello spazio della scena, simulati come pendolo)
  const hook = new Group();
  const hb = new Mesh(new BoxGeometry(.7, .9, .45), yel); hb.castShadow = true; hook.add(hb);
  const hk = new Mesh(new CylinderGeometry(.08, .08, .6, 8), steel); hk.position.y = -.7; hook.add(hk);
  const load = new Group(); load.position.y = -3.0; hook.add(load);
  const pallet = new Mesh(new BoxGeometry(2.2, .22, 1.6), new MeshStandardMaterial({ color: 0x8b6a43, roughness: .9 })); pallet.castShadow = pallet.receiveShadow = true; load.add(pallet);
  const brickCols = [0xb9573e, 0xc4664b, 0xa84d36, 0xbf5c42];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const b = new Mesh(new BoxGeometry(.5, .26, .46), new MeshStandardMaterial({ color: brickCols[(r + i + j) % 4], roughness: .85 }));
    b.position.set(-.78 + i * .52 + (r % 2 ? .1 : 0) * (i < 3 ? 1 : 0), .26 + r * .27, -.5 + j * .5); b.castShadow = true; load.add(b);
  }
  const slingMat = new LineBasicMaterial({ color: 0x2b2b2e });
  [[-1, -.7], [1, -.7], [-1, .7], [1, .7]].forEach(([x, z]) => {
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, -.95, 0, x, -3 + 1.4, z], 3));
    hook.add(new Line(g, slingMat));
  });
  const cableG = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Array(12).fill(0), 3));
  const cable = new LineSegments(cableG, new LineBasicMaterial({ color: 0x222226 }));
  cable.frustumCulled = false;

  return { crane, slew, trolley, hook, cable, H, by, L };
}


function buildSite() {
  const g = new Group();
  const conc = new MeshStandardMaterial({ color: 0xdcd8d1, roughness: .92 });
  const concD = new MeshStandardMaterial({ color: 0xbdb8b0, roughness: .95 });
  const brick = new MeshStandardMaterial({ color: 0xc98a5c, roughness: .9 });
  const win = new MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc47a, emissiveIntensity: .55, roughness: .3 });
  const glass = new MeshStandardMaterial({ color: 0x9cb7c4, metalness: .3, roughness: .15 });
  const tube = new MeshStandardMaterial({ color: 0x8a8d92, metalness: .7, roughness: .35 });
  const wood = new MeshStandardMaterial({ color: 0xb8894f, roughness: .85 });
  const net = new MeshStandardMaterial({ color: 0x3f7f4a, transparent: true, opacity: .14, roughness: 1, depthWrite: false });
  const box = (w, h, d, m, x, y, z) => { const b = new Mesh(new BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  // Edificio in costruzione: telaio in calcestruzzo, 5 piani (l'ultimo ancora al grezzo)
  const X0 = -12, X1 = 12, Z0 = -5, Z1 = 5, FH = 3.2, NF = 6, W = X1 - X0, D = Z1 - Z0, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
  for (let f = 0; f <= NF; f++) { const y = f * FH; box(W + .6, .35, D + .6, f ? conc : concD, cx, y + .175, cz); }
  const cols = []; for (let x = X0; x <= X1 + .01; x += 4) for (const z of [Z0, Z1]) cols.push([x, z]);
  for (let f = 0; f < NF; f++) cols.forEach(([x, z]) => box(.45, FH - .35, .45, conc, x, f * FH + .35 + (FH - .35) / 2, z));
  // Tamponamenti con finestre sui primi 3 piani (fronte e lato)
  for (let f = 0; f < 4; f++) {
    const y0 = f * FH + .35, hh = FH - .35;
    for (let x = X0; x < X1 - .01; x += 4) {
      box(3.55, .9, .3, brick, x + 2, y0 + .45, Z1);
      box(3.55, .55, .3, brick, x + 2, y0 + hh - .28, Z1);
      box(.5, hh - 1.45, .3, brick, x + .55, y0 + .9 + (hh - 1.45) / 2, Z1); box(.5, hh - 1.45, .3, brick, x + 3.45, y0 + .9 + (hh - 1.45) / 2, Z1);
      box(2.4, hh - 1.45, .08, (x / 4 + f) % 3 === 0 ? glass : win, x + 2, y0 + .9 + (hh - 1.45) / 2, Z1 - .05);
    }
    for (let z = Z0; z < Z1 - .01; z += 5) { box(.3, hh, 5, brick, X1, y0 + hh / 2, z + 2.5); box(.08, hh - 1.45, 2.6, win, X1 + .05, y0 + .9 + (hh - 1.45) / 2, z + 2.5); }
  }
  // Piano in corso: solo pilastri con ferri d'attesa
  const reb = []; cols.forEach(([x, z]) => { for (const [dx, dz] of [[-.12, -.12], [.12, -.12], [-.12, .12], [.12, .12]]) reb.push([V(x + dx, NF * FH + .35, z + dz), V(x + dx, NF * FH + 1.6, z + dz), .035]); });
  g.add(members(reb, .035, new MeshStandardMaterial({ color: 0x6b4a32, roughness: .7 })));
  // Ponteggio sul fronte
  const SX0 = 0, SX1 = 12, SZ0 = Z1 + .5, SZ1 = Z1 + 1.7, SH = 19.8, LV = 2;
  const T = [];
  for (let x = SX0; x <= SX1 + .01; x += 2) for (const z of [SZ0, SZ1]) T.push([V(x, .35, z), V(x, SH, z), .07]);
  for (let y = LV; y <= SH; y += LV) { for (const z of [SZ0, SZ1]) T.push([V(SX0, y, z), V(SX1, y, z), .06]); for (let x = SX0; x <= SX1 + .01; x += 2) T.push([V(x, y, SZ0), V(x, y, SZ1), .05]); T.push([V(SX0, y + 1, SZ1), V(SX1, y + 1, SZ1), .05]); }
  for (let x = SX0; x < SX1 - .01; x += 4) for (let y = 0; y < SH - LV; y += LV * 2) T.push([V(x, y + .35, SZ1), V(x + 4, y + LV * 2, SZ1), .05]);
  g.add(members(T, .06, tube));
  for (let y = LV; y <= SH; y += LV) { box(SX1 - SX0, .08, SZ1 - SZ0 - .1, wood, (SX0 + SX1) / 2, y + .05, (SZ0 + SZ1) / 2); box(SX1 - SX0, .22, .04, wood, (SX0 + SX1) / 2, y + .19, SZ1 + .02); }
  const n = new Mesh(new PlaneGeometry(SX1 - SX0, SH - 4), net); n.position.set((SX0 + SX1) / 2, 4 + (SH - 4) / 2, SZ1 + .12); g.add(n);
  g.position.set(-15, 0, -3); g.rotation.y = .42;
  return g;
}

function start(el, opt = {}) {
  let renderer;
  try { renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' }); } catch (e) { return null; }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  const cv = renderer.domElement; cv.className = 'crane3d'; el.appendChild(cv);

  const scene = new Scene();
  const cam = new PerspectiveCamera(30, 1, .5, 400);
  cam.position.set(-6, 14, 82); cam.lookAt(-6, 17, 0);
  scene.add(new HemisphereLight(0xfff6ea, 0x8a8780, 1.15));
  scene.add(new AmbientLight(0xffffff, .2));
  const sun = new DirectionalLight(0xfff1dc, 2.1); sun.position.set(-40, 70, 45); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -10, near: 10, far: 200 }); sun.shadow.bias = -.0005;
  scene.add(sun); scene.add(sun.target);

  const C = buildCrane();
  const root = new Group(); root.add(C.crane); root.add(buildSite()); scene.add(root); scene.add(C.hook); scene.add(C.cable);
  const ground = new Mesh(new PlaneGeometry(400, 400), new ShadowMaterial({ opacity: .18 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; root.add(ground);

  // Posiziona la gru in un punto preciso dello schermo (frazioni della larghezza/altezza)
  const ray = new Raycaster(), pl = new Plane(new Vector3(0, 1, 0), 0), tmp = new Vector3();
  function place() {
    const r = el.getBoundingClientRect(), w = Math.max(1, r.width), hh = Math.max(1, r.height);
    renderer.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix();
    const fx = opt.x ?? .86, fy = opt.y ?? .84;
    ray.setFromCamera(new Vector2(fx * 2 - 1, -(fy * 2 - 1)), cam);
    if (ray.ray.intersectPlane(pl, tmp)) root.position.set(tmp.x, 0, tmp.z);
    root.scale.setScalar(opt.scale ?? 1);
    sun.target.position.copy(root.position);
  }

  // Stato fisico
  let mx = .5, my = .45, slew = .6, slewV = 0, tr = 14, trV = 0, Lc = 9, LcV = 0;
  const P = new Vector3(), Pp = new Vector3(), A = new Vector3(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  let inited = false, active = true, last = 0, idle = 0, raf = 0;
  const onMove = e => { if (e.pointerType && e.pointerType !== 'mouse') return; const r = el.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width; my = (e.clientY - r.top) / r.height; idle = 0; wake(); };
  window.addEventListener('pointermove', onMove, { passive: true });
  const ro = new ResizeObserver(() => { place(); wake(); }); ro.observe(el);
  const io = new IntersectionObserver(es => { active = es[0].isIntersecting; if (active) wake(); }); io.observe(el);

  function anchor(out) { C.trolley.getWorldPosition(out); out.y -= .55 * root.scale.x; return out; }
  function frame(t) {
    raf = 0; if (!active || !el.isConnected) return;
    const dt = Math.min(.04, last ? (t - last) / 1000 : .016); last = t; idle += dt;
    const auto = idle > 6 ? Math.sin(t / 4000) * .25 : 0;
    const mxx = idle > 6 ? .5 + auto : mx;
    const tSlew = .15 + mxx * .95, tTr = 5 + (1 - mxx) * 17;
    const tL = 4 + Math.max(0, Math.min(1, my)) * 16;
    const a1 = (tSlew - slew) * 6 - slewV * 4.5; slewV += a1 * dt; slew += slewV * dt;
    const a2 = (tTr - tr) * 9 - trV * 6; trV += a2 * dt; tr += trV * dt;
    const a3 = (tL - Lc) * 8 - LcV * 6; LcV += a3 * dt; Lc += LcV * dt;
    C.slew.rotation.y = slew; C.trolley.position.x = -tr;
    root.updateMatrixWorld(true);
    anchor(A);
    const Ls = Lc * root.scale.x;
    if (!inited) { P.copy(A).y -= Ls; Pp.copy(P); inited = true; }
    // Pendolo (Verlet) con smorzamento
    const vel = new Vector3().subVectors(P, Pp).multiplyScalar(.985);
    Pp.copy(P); P.add(vel); P.y -= 9.8 * root.scale.x * 3 * dt * dt * 60;
    const d = new Vector3().subVectors(P, A); d.setLength(Ls); P.copy(A).add(d);
    C.hook.position.copy(P); C.hook.scale.setScalar(root.scale.x);
    q.setFromUnitVectors(up, new Vector3().subVectors(A, P).normalize()); C.hook.quaternion.slerp(q, .5);
    C.hook.rotation.y += slew * .0; // carico orientato come il braccio
    const pos = C.cable.geometry.attributes.position; const off = .18 * root.scale.x;
    const hp = new Vector3(0, .45, 0).applyQuaternion(C.hook.quaternion).multiplyScalar(root.scale.x).add(P);
    pos.setXYZ(0, A.x - off, A.y, A.z); pos.setXYZ(1, hp.x - off, hp.y, hp.z); pos.setXYZ(2, A.x + off, A.y, A.z); pos.setXYZ(3, hp.x + off, hp.y, hp.z);
    pos.needsUpdate = true;
    renderer.render(scene, cam);
    const moving = Math.abs(slewV) > .002 || Math.abs(trV) > .01 || Math.abs(LcV) > .01 || vel.length() > .0005 * root.scale.x || idle > 6;
    if (moving || !opt.lazy) raf = requestAnimationFrame(frame); else last = 0;
  }
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }
  place(); wake();
  return { destroy() { window.removeEventListener('pointermove', onMove); ro.disconnect(); io.disconnect(); cancelAnimationFrame(raf); renderer.dispose(); cv.remove(); } };
}
window.Crane3D = { start };
