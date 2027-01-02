type Tile = { src: string; w: number; h: number; pos: number[] };
export type Atlas = {
  tile: number;
  columns: number;
  pages: { src: string; tiles: Tile[] }[];
};
type Photo = {
  src: string;
  pos: number[];
  page: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  ratio: number;
  x: number;
  y: number;
  w: number;
  h: number;
  d: number;
  opacity: number;
  progress?: number;
  haze: number;
  depth: number;
  hover: number;
  fade: number;
};
type Flight = {
  start: number[];
  end: number[];
  elapsed: number;
  back: number[];
  from: number;
  to: number;
  startZoom: number;
  endZoom: number;
};
export type Status = {
  zoom: number;
  inside: boolean;
  spin: boolean;
  selected: string | null;
  empty: boolean;
  failed: boolean;
};
const { sin, cos, PI } = Math,
  clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const size = 70,
  fog = 0.8;
export function createScene(
  canvas: HTMLCanvasElement,
  atlas: Atlas,
  overview: HTMLImageElement,
  notify: (s: Status) => void,
) {
  const ctx = canvas.getContext("2d")!;
  const book = canvas.parentElement!;
  const corner =
    parseFloat(getComputedStyle(document.documentElement).fontSize) / 4;
  let width = 0,
    height = 0,
    scale = 0,
    zoom = 1,
    spin = false,
    disposed = false;
  let visible: Photo[] = [];
  const sheets = new Map<number, HTMLImageElement>([[0, overview]]);
  // Approximate a Gaussian with three sliding box passes per axis.
  // Clamp within each tile so adjacent photographs never bleed into it.
  function previewLevel(radius: number) {
    const softTile = 46;
    const softSheets = new Map<number, HTMLCanvasElement>();

    const softSize = (n: number) =>
      Math.ceil((n * (softTile - 2)) / (atlas.tile - 2));
    function softSheet(page: number) {
      const cached = softSheets.get(page);
      if (cached) return cached;
      const sheet = document.createElement("canvas");
      const tiles = atlas.pages[page].tiles;
      sheet.width = atlas.columns * softTile;
      sheet.height = Math.ceil(tiles.length / atlas.columns) * softTile;
      const pen = sheet.getContext("2d")!;
      pen.imageSmoothingQuality = "high";
      tiles.forEach(({ w, h }, i) => {
        const col = i % atlas.columns,
          row = Math.floor(i / atlas.columns);
        pen.drawImage(
          sheets.get(page)!,
          col * atlas.tile + 1,
          row * atlas.tile + 1,
          w,
          h,
          col * softTile + 1,
          row * softTile + 1,
          softSize(w),
          softSize(h),
        );
      });
      const pixels = pen.getImageData(0, 0, sheet.width, sheet.height);
      const data = pixels.data;
      const line = new Uint8ClampedArray(softTile);
      const stride = sheet.width * 4;
      function blurLine(start: number, step: number, length: number) {
        for (let c = 0; c < 3; c++) {
          const base = start + c;
          let sum = 0;
          for (let k = -radius; k < length; k++) {
            sum += data[base + clamp(k + radius, 0, length - 1) * step];
            if (k < 0) {
              sum += data[base];
              continue;
            }
            line[k] = sum / (2 * radius + 1);
            sum -= data[base + Math.max(0, k - radius) * step];
          }
          for (let k = 0; k < length; k++) data[base + k * step] = line[k];
        }
      }
      tiles.forEach((tile, i) => {
        const w = softSize(tile.w),
          h = softSize(tile.h);
        const offset =
          ((i % atlas.columns) * softTile + 1) * 4 +
          (Math.floor(i / atlas.columns) * softTile + 1) * stride;
        for (let pass = 0; pass < 3; pass++) {
          for (let y = 0; y < h; y++) blurLine(offset + y * stride, 4, w);
          for (let x = 0; x < w; x++) blurLine(offset + x * 4, stride, h);
        }
      });
      pen.putImageData(pixels, 0, 0);
      softSheets.set(page, sheet);
      return sheet;
    }
    return (p: Photo) =>
      ctx.drawImage(
        softSheet(p.page),
        ((p.sx - 1) / atlas.tile) * softTile + 1,
        ((p.sy - 1) / atlas.tile) * softTile + 1,
        softSize(p.sw),
        softSize(p.sh),
        p.x,
        p.y,
        p.w,
        p.h,
      );
  }
  const drawSoft = previewLevel(1),
    drawDistant = previewLevel(3);
  let mouse: [number, number] | undefined;
  let retained = new Set<Photo>();
  const pending = new Set<number>(),
    failed = new Set<number>();
  let original: HTMLImageElement | null = null;
  let hoverPhoto: Photo | undefined;
  let hoverImage: HTMLImageElement | undefined;
  let hoverTimer: number | undefined;
  function loadFull(photo: Photo) {
    const image = new Image();
    image.decoding = "async";
    image.onload = redraw;
    image.src = photo.src;
    return image;
  }
  function updateHover(photo?: Photo) {
    if (photo === hoverPhoto) return;
    window.clearTimeout(hoverTimer);
    if (hoverImage && hoverImage !== original && !hoverImage.complete)
      hoverImage.removeAttribute("src");
    hoverImage = undefined;
    hoverPhoto = photo;
    if (photo) {
      hoverTimer = window.setTimeout(() => {
        hoverImage = loadFull(photo);
      }, 180);
    }
  }
  let bg = getComputedStyle(canvas).backgroundColor;
  const theme = new MutationObserver(() => {
    bg = getComputedStyle(canvas).backgroundColor;
    redraw();
  });
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  let previous: Status | undefined;
  const photos: Photo[] = atlas.pages.flatMap(({ tiles }, page) =>
    tiles.map(({ src, pos, w, h }, i) => ({
      src,
      pos,
      page,
      sx: (i % atlas.columns) * atlas.tile + 1,
      sy: Math.floor(i / atlas.columns) * atlas.tile + 1,
      sw: w,
      sh: h,
      ratio: w / h,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      d: 0,
      opacity: 1,
      haze: 0,
      depth: 0,
      hover: 0,
      fade: page ? 0 : 1,
    })),
  );
  function requestSheet(page: number) {
    if (
      disposed ||
      pending.size >= 2 ||
      sheets.has(page) ||
      pending.has(page) ||
      failed.has(page)
    )
      return;
    pending.add(page);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (disposed) return;
      pending.delete(page);
      sheets.set(page, img);
      redraw();
    };
    img.onerror = () => {
      if (disposed) return;
      pending.delete(page);
      failed.add(page);
      redraw();
    };
    img.src = atlas.pages[page].src;
  }
  // Critically damped interpolation gives drag and wheel gestures a short
  // acceleration and deceleration without overshoot at rest.
  const homeDistance = 3.6,
    minZoom = 0.32,
    nearClip = 0.28;
  const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
  const dot = (a: number[], b: number[]) =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Post-multiply by rotations in camera space. A horizontal drag turns
  // around screen up even when looking straight along the world's Y axis.
  function unit(q: number[]) {
    const length = Math.hypot(...q);
    return q.map((v) => v / length);
  }
  function multiply([x, y, z, w]: number[], [a, b, c, d]: number[]) {
    return unit([
      w * a + x * d + y * c - z * b,
      w * b + y * d + z * a - x * c,
      w * c + z * d + x * b - y * a,
      w * d - x * a - y * b - z * c,
    ]);
  }
  function localTurn(turn: number, tilt: number) {
    return multiply(
      [0, sin(turn / 2), 0, cos(turn / 2)],
      [-sin(tilt / 2), 0, 0, cos(tilt / 2)],
    );
  }
  function basis([x, y, z, w]: number[]) {
    return {
      right: [
        1 - 2 * (y * y + z * z),
        2 * (x * y + w * z),
        2 * (x * z - w * y),
      ],
      up: [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
      back: [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
    };
  }
  const initial = localTurn(-0.6, 0.36),
    rotation = initial.slice();
  const eye = basis(initial).back.map((v) => v * homeDistance);
  const target = { rotation: initial, zoom, eye: eye.slice(), speed: 0 },
    velocity: Record<string, number> = {};
  // Keep input, cursor tilt, and the on-screen mode in sync.
  function lookingAround() {
    return zoom >= 1.6;
  }
  function rotateCamera(turn: number, tilt: number) {
    const old = basis(target.rotation);
    target.rotation = multiply(target.rotation, localTurn(turn, tilt));
    // A close view turns in place. The overview orbits the centre.
    if (!lookingAround()) {
      const next = basis(target.rotation);
      const coords = ["right", "up", "back"].map((key) =>
        dot(target.eye, old[key as keyof typeof old]),
      );
      target.eye = next.back.map(
        (v, i) =>
          next.right[i] * coords[0] + next.up[i] * coords[1] + v * coords[2],
      );
    }
  }
  // Enlarge the space between centres while keeping billboard dimensions
  // fixed in world units. The overview keeps its original framing.
  const insideScale = 1.8;
  function lens(position: number[]) {
    const distance = Math.hypot(...position);
    const inside = smooth((2.6 - distance) / 1.8);
    const radius = 1 + (insideScale - 1) * inside;
    const focal = Math.max(1, (scale * 1.34) / (1 + 0.42 * (radius - 1)));
    return { distance, radius, focal };
  }
  // Signed distance along the viewing ray. Continue through the origin
  // instead of asymptotically approaching it as zoom increases.
  function travel(z: number) {
    return (
      homeDistance / z - 0.9 * (Math.max(0, Math.log(z)) / Math.log(4)) ** 2
    );
  }
  function hazeAt(depth: number, near: number, far: number) {
    return fog * clamp((2 * (depth - near)) / (far - near));
  }
  function pan(x: number, y: number) {
    const { right, up } = basis(target.rotation);
    const units =
      Math.max(0.65, Math.abs(travel(target.zoom))) / lens(target.eye).focal;
    const weight = clamp((target.zoom - minZoom) / 0.4);
    target.eye = target.eye.map(
      (v, i) => v + weight * units * (up[i] * y - right[i] * x),
    );
  }
  function camera(position: number[], orientation: number[]) {
    const { right, up, back } = basis(orientation);
    const { focal, radius } = lens(position);
    return function project(point: number[], photo = false) {
      const delta = point.map((v, i) => v * radius - position[i]);
      const depth = -dot(delta, back);
      if (depth <= (photo ? 0 : nearClip)) return null;
      const f = focal / Math.max(nearClip, depth);
      return [
        width / 2 + dot(delta, right) * f,
        height / 2 - dot(delta, up) * f,
        depth,
        f,
      ];
    };
  }
  let speed = 0;
  function ease(
    key: string,
    value: number,
    dt: number,
    to: number = target[key as "zoom" | "speed"],
  ) {
    const time = key === "speed" ? 110 : 42;
    const delta = value - to,
      v = velocity[key] || 0,
      k = v + delta / time;
    const decay = Math.exp(-dt / time);
    velocity[key] = (v - (k * dt) / time) * decay;
    if (Math.abs(delta) + Math.abs(v * time) < 0.00001) {
      velocity[key] = 0;
      return to;
    }
    return to + (delta + k * dt) * decay;
  }
  let frame = 0,
    last = 0;
  function redraw() {
    if (!disposed && !frame) frame = requestAnimationFrame(draw);
  }
  // Fade over time on crossing a discrete boundary, even if travel stops.
  function proximity(photo: Photo, inside: boolean, dt: number) {
    const end = inside ? 0 : 1;
    photo.progress ??= end;
    photo.progress += clamp(end - photo.progress, -dt / 160, dt / 160);
    photo.opacity = smooth(photo.progress);
    return photo.progress !== end;
  }
  // The pointer changes only the viewing direction, never the camera path.
  let lookX = 0,
    lookY = 0,
    aimX = 0,
    aimY = 0,
    selected: Photo | null = null,
    flight: Flight | null = null;
  function clearLook() {
    aimX = aimY = 0;
    redraw();
  }
  function interrupt() {
    clearLook();
    if (flight) {
      target.eye = eye.slice();
      target.zoom = zoom;
      target.rotation = unit(rotation);
      flight = null;
    }
    selected = null;
    original = null;
  }
  function zoomAt(distance: number) {
    let lo = minZoom,
      hi = 12;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (travel(mid) > distance) lo = mid;
      else hi = mid;
    }
    return distance <= travel(12) ? 12 : (lo + hi) / 2;
  }
  // Solve for the eye position because the point cloud expands on approach.
  function focusPosition(point: number[], back: number[], depth: number) {
    let low = 1,
      high = insideScale;
    for (let i = 0; i < 24; i++) {
      const radius = (low + high) / 2;
      const position = point.map((v, k) => v * radius + back[k] * depth);
      if (lens(position).radius > radius) low = radius;
      else high = radius;
    }
    return point.map((v, k) => v * low + back[k] * depth);
  }
  function focusPhoto(p: Photo) {
    interrupt();
    spin = false;
    speed = velocity.speed = 0;

    const start = multiply(unit(rotation), localTurn(lookX, lookY));
    lookX = lookY = velocity.lookX = velocity.lookY = 0;
    const { radius } = lens(eye),
      axes = basis(start);
    const offset = eye.map((v, i) => v - p.pos[i] * radius);
    const distance = Math.hypot(...offset),
      back = unit(offset);
    const turn = Math.atan2(dot(back, axes.right), dot(back, axes.back));
    const tilt = Math.asin(clamp(dot(back, axes.up), -1, 1));
    const end = multiply(start, localTurn(turn, tilt));
    const depth = Math.max(
      nearClip + 0.035,
      Math.min(distance * 0.78, (0.00195 * size) / 0.44),
    );
    selected = p;
    original =
      hoverPhoto === p &&
      hoverImage &&
      !(hoverImage.complete && !hoverImage.naturalWidth)
        ? hoverImage
        : loadFull(p);
    updateHover();
    flight = {
      start,
      end,
      elapsed: 0,
      back,
      from: distance,
      to: depth,
      startZoom: zoom,
      endZoom: zoomAt(travel(zoom) - Math.max(0, distance - depth)),
    };
    for (const key of Object.keys(velocity)) velocity[key] = 0;
    redraw();
  }
  function advanceFocus(dt: number) {
    const m = flight!;
    m.elapsed += dt;
    const t = smooth(m.elapsed / 620);
    target.rotation = unit(m.start.map((v, i) => v + (m.end[i] - v) * t));
    target.eye = focusPosition(
      selected!.pos,
      m.back,
      m.from + (m.to - m.from) * t,
    );
    target.zoom = m.startZoom + (m.endZoom - m.startZoom) * t;
    if (t === 1) flight = null;
  }
  function draw(now: number) {
    frame = 0;
    const dt = Math.min(50, now - last);
    last = now;
    if (flight) advanceFocus(dt);
    zoom = ease("zoom", zoom, dt);
    if (!lookingAround()) {
      aimX = aimY = lookX = lookY = velocity.lookX = velocity.lookY = 0;
    }
    lookX = ease("lookX", lookX, dt, aimX);
    lookY = ease("lookY", lookY, dt, aimY);
    const navigating = flight || lookX !== aimX || lookY !== aimY;
    target.speed = spin ? 1 : 0;
    speed = ease("speed", speed, dt);
    if (speed) rotateCamera(speed * dt * 0.00018, 0);
    // Opposite quaternion signs describe the same pose. Ease along the short arc.
    if (rotation.reduce((sum, v, i) => sum + v * target.rotation[i], 0) < 0) {
      target.rotation = target.rotation.map((v) => -v);
    }
    for (let i = 0; i < 4; i++)
      rotation[i] = ease("rotation" + i, rotation[i], dt, target.rotation[i]);
    for (let i = 0; i < 3; i++)
      eye[i] = ease("eye" + i, eye[i], dt, target.eye[i]);
    let moving =
      speed !== 0 ||
      target.speed !== 0 ||
      rotation.some((v, i) => v !== target.rotation[i]) ||
      zoom !== target.zoom ||
      eye.some((v, i) => v !== target.eye[i]);
    const view = multiply(unit(rotation), localTurn(lookX, lookY));
    const project = camera(eye, view);
    ctx.clearRect(0, 0, width, height);

    const { radius } = lens(eye);
    const centreDepth = dot(eye, basis(view).back);
    const internalNear = Math.max(nearClip, centreDepth - radius);
    const blend = smooth((zoom - 1) / 0.25);
    const base: Photo[] = [],
      detail: Photo[] = [];
    const detailOpacity = smooth((zoom - 1.55) / 0.65);
    for (const p of photos) {
      if (p.page && !detailOpacity && p !== selected) {
        p.fade = 0;
        continue;
      }
      const q = project(p.pos, true);
      if (proximity(p, !q || q[2] <= nearClip, dt)) moving = true;
      if (!q || !p.opacity) continue;
      const [x, y, d, f] = q;
      const natural = f * 0.00195 * size;
      const edge =
        p === selected
          ? natural +
            Math.max(0, scale * 0.42 - natural) *
              smooth((flight?.elapsed ?? 620) / 620)
          : natural;
      p.w = edge * Math.min(1, p.ratio);
      p.h = edge * Math.min(1, 1 / p.ratio);
      p.x = x - p.w / 2;
      p.y = y - p.h / 2;
      p.d = d;

      if (p.x >= width || p.y >= height || p.x + p.w <= 0 || p.y + p.h <= 0)
        continue;
      (p.page ? detail : base).push(p);
    }
    // Bins govern admission only. Crossing a bin boundary while rotating
    // should never evict a photo that is still on screen.
    const cell = Math.max(36, scale * 0.095);
    const key = (p: Photo) =>
      Math.floor((p.x + p.w / 2) / cell) +
      ":" +
      Math.floor((p.y + p.h / 2) / cell);
    const occupied = new Set(base.map(key));
    const reserved = base.slice();
    if (selected && detail.includes(selected)) reserved.push(selected);
    const chosen = new Set<Photo>();
    for (const p of detail) {
      if (p === selected || !retained.has(p)) continue;
      chosen.add(p);
      reserved.push(p);
      occupied.add(key(p));
    }
    detail.sort((a, b) => a.d - b.d);
    for (const p of detail) {
      const bin = key(p);
      if (chosen.size >= 56) break;
      if (p === selected || occupied.has(bin) || failed.has(p.page)) continue;
      // Adjacent cells can still overlap heavily near the camera.
      if (
        reserved.some((q) => {
          const w = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
          if (w <= 0) return false;
          const h = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
          return w * h > 0.3 * Math.min(p.w * p.h, q.w * q.h);
        })
      )
        continue;
      reserved.push(p);
      occupied.add(bin);
      chosen.add(p);
    }
    retained = new Set<Photo>();
    for (const p of chosen) {
      if (sheets.has(p.page)) retained.add(p);
      else if (!flight && !pointers.size) requestSheet(p.page);
    }
    visible = base;
    for (const p of detail) {
      const end =
        p === selected
          ? 1
          : chosen.has(p) && sheets.has(p.page)
            ? detailOpacity
            : 0;
      p.fade += clamp(end - p.fade, -dt / 300, dt / 300);
      if (Math.abs(p.fade - end) > 0.001) moving = true;
      if (p.fade > 0 && sheets.has(p.page)) visible.push(p);
    }
    visible.sort(
      (a, b) => Number(a === selected) - Number(b === selected) || b.d - a.d,
    );
    // Use the actual frontmost billboard after screen-space separation.
    // Blend back to the interior range across the first zoom step.
    if (visible.length) {
      const closest = Math.min(...visible.map((p) => p.d));
      const near =
        blend === 1 ? internalNear : closest + (internalNear - closest) * blend;
      const far = Math.max(near + 0.01, centreDepth + radius);
      visible = visible.filter((p) => {
        p.depth = p === selected ? 0 : clamp((p.d - near) / (far - near));
        p.haze = p === selected ? 0 : hazeAt(p.d, near, far);
        return p.haze < 1;
      });
    }

    const status = {
      zoom: Math.round(zoom * 100),
      inside: lookingAround(),
      spin,
      selected: selected?.src ?? null,
      empty: !visible.length,
      failed: failed.size > 0,
    };
    if (
      !previous ||
      Object.keys(status).some(
        (k) => status[k as keyof Status] !== previous![k as keyof Status],
      )
    ) {
      notify(status);
      previous = status;
    }
    const hovered =
      mouse && !pointers.size && !flight ? hit(...mouse) : undefined;
    const snapped =
      selected && !flight && visible.includes(selected) ? selected : null;
    book.toggleAttribute("data-photo-hover", !!snapped && hovered === snapped);
    if (snapped) {
      book.style.setProperty("--photo-top", Math.round(snapped.y + 6) + "px");
      book.style.setProperty(
        "--photo-right",
        Math.round(snapped.x + snapped.w - 6) + "px",
      );
    } else if (book.style.getPropertyValue("--photo-top")) {
      book.style.removeProperty("--photo-top");
      book.style.removeProperty("--photo-right");
    }
    const candidate = pointers.size && !dragged ? pressedPhoto : hovered;
    updateHover(candidate === selected ? undefined : candidate);
    if (mouse && !pointers.size) {
      const cursor = hovered ? "pointer" : "grab";
      if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }
    ctx.fillStyle = bg;
    for (const p of visible) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, corner);
      ctx.clip();
      const alpha = p.opacity * p.fade;
      const focus = p === hovered ? 1 : 0;
      p.hover += clamp(focus - p.hover, -dt / 160, dt / 160);
      if (p.hover !== focus) moving = true;
      const emphasis = smooth(p.hover);
      const haze = p.haze * alpha * (1 - emphasis);
      ctx.globalAlpha = (alpha - haze) / (1 - haze);
      const full =
        p === selected ? original : p === hoverPhoto ? hoverImage : undefined;
      if (full?.complete && full.naturalWidth)
        ctx.drawImage(full, p.x, p.y, p.w, p.h);
      else {
        // Blend adjacent levels. Preserve the slight softening of oversize thumbnails.
        const softness =
          Math.max(smooth((p.w / p.sw - 1.15) / 1.3), 2 * smooth(p.depth)) *
          (1 - emphasis);
        const blur = softness > 1 ? softness - 1 : softness;
        const layer = ctx.globalAlpha;
        // Preserve total opacity even while a near photo fades out.
        if (blur < 1) {
          ctx.globalAlpha = (layer * (1 - blur)) / (1 - layer * blur);
          if (softness > 1) drawSoft(p);
          else
            ctx.drawImage(
              sheets.get(p.page)!,
              p.sx,
              p.sy,
              p.sw,
              p.sh,
              p.x,
              p.y,
              p.w,
              p.h,
            );
        }
        if (blur > 0) {
          ctx.globalAlpha = layer * blur;
          if (softness > 1) drawDistant(p);
          else drawSoft(p);
        }
      }
      ctx.globalAlpha = haze;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.restore();
    }
    if (moving || navigating) redraw();
  }
  function spinning(value: boolean) {
    interrupt();
    spin = value;
    redraw();
  }
  function magnify(mult: number, x = width / 2, y = height / 2) {
    const previous = target.zoom,
      next = clamp(previous * mult, minZoom, 12);
    if (previous === next) return;
    const { right, up, back } = basis(target.rotation);
    const from = travel(previous),
      to = travel(next);
    const focal = lens(target.eye).focal;
    // Advance on the cursor ray. On retreat, progressively return to the
    // centred orbit so the last zoom step has no residual lateral offset.
    const weight = (z: number) => 1 - minZoom / z;
    const retain = next < previous ? weight(next) / weight(previous) : 1;
    target.eye = target.eye.map((v, i) => {
      if (next === minZoom) return back[i] * to;
      if (next < previous) return back[i] * to + (v - back[i] * from) * retain;
      const lateral =
        ((x - width / 2) * right[i] + (height / 2 - y) * up[i]) / focal;
      return (
        v +
        (from - to) * -back[i] +
        Math.max(0, Math.min(homeDistance, from) - to) * lateral
      );
    });
    target.zoom = next;
    redraw();
  }
  function home() {
    interrupt();
    Object.assign(target, { rotation: initial, zoom: 1, speed: 0 });
    target.eye = basis(target.rotation).back.map((v) => v * homeDistance);
    speed = 0;
    spinning(false);
  }
  function manualZoom(mult: number, x?: number, y?: number) {
    interrupt();
    magnify(mult, x, y);
  }

  const pointers = new Map<number, [number, number]>();
  let dragged = false,
    start: [number, number],
    pressedPhoto: Photo | undefined;
  const hit = (x: number, y: number) =>
    visible.findLast(
      (p) =>
        p.opacity * p.fade > 0.5 &&
        x >= p.x &&
        x <= p.x + p.w &&
        y >= p.y &&
        y <= p.y + p.h,
    );
  canvas.onwheel = (e) => {
    e.preventDefault();
    manualZoom(
      Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -150, 150) * 0.0025),
      e.offsetX,
      e.offsetY,
    );
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    mouse = undefined;
    redraw();
    canvas.setPointerCapture(e.pointerId);
    start = [e.offsetX, e.offsetY];
    pointers.set(e.pointerId, start);
    dragged = pointers.size > 1;
    pressedPhoto = hit(...start);
    canvas.style.cursor = "grabbing";
    if (spin) spinning(false);
  };
  canvas.onpointermove = (e) => {
    const x = e.offsetX,
      y = e.offsetY,
      prev = pointers.get(e.pointerId);
    if (!prev) {
      if (
        lookingAround() &&
        e.pointerType === "mouse" &&
        !pointers.size &&
        !spin &&
        !flight
      ) {
        aimX = -clamp((2 * x) / width - 1, -1, 1) * 0.055;
        aimY = clamp((2 * y) / height - 1, -1, 1) * 0.045;
        redraw();
      }
      if (e.pointerType === "mouse" && !pointers.size) {
        const changed = hit(x, y) !== (mouse && hit(...mouse));
        mouse = [x, y];
        if (changed) redraw();
      }
      return;
    }
    const mx = x - prev[0],
      my = y - prev[1];
    if (!dragged && Math.hypot(x - start[0], y - start[1]) <= 4) return;
    if (!dragged || flight || selected) interrupt();
    dragged = true;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()].find((v) => v !== prev)!;
      magnify(
        Math.hypot(x - a, y - b) /
          Math.max(1, Math.hypot(prev[0] - a, prev[1] - b)),
        (a + prev[0]) / 2,
        (b + prev[1]) / 2,
      );
      pan(mx / 2, my / 2);
    } else if (e.shiftKey) {
      pan(mx, my);
    } else {
      const rate = lookingAround() ? 1 / lens(target.eye).focal : -0.007;
      rotateCamera(mx * rate, -my * rate);
    }
    pointers.set(e.pointerId, [x, y]);
    redraw();
  };
  canvas.onpointerleave = (event) => {
    mouse = undefined;
    redraw();
    if (!(
      event.relatedTarget instanceof HTMLAnchorElement &&
      book.contains(event.relatedTarget)
    ))
      clearLook();
  };
  canvas.onpointercancel = (e) => pointers.delete(e.pointerId);
  canvas.onpointerup = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    canvas.style.cursor = "grab";
    if (!dragged && pressedPhoto) focusPhoto(pressedPhoto);
    if (e.pointerType === "mouse") mouse = [e.offsetX, e.offsetY];
    pressedPhoto = undefined;
    redraw();
  };

  const resize = new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    scale = Math.min(width, height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  });
  resize.observe(canvas);
  const turn = () => {
    if (lookingAround() || !visible.length) {
      spinning(false);
      rotateCamera(PI, 0);
      redraw();
    }
  };
  const keydown = (e: KeyboardEvent) => {
    if (
      e.defaultPrevented ||
      !(
        e.target === canvas ||
        e.target === document.body ||
        (e.target instanceof HTMLButtonElement &&
          canvas.parentElement?.contains(e.target) &&
          e.code !== "Space")
      )
    )
      return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.code) {
      case "Space":
        spinning(!spin);
        break;
      case "KeyR":
      case "Escape":
        home();
        break;
      case "KeyB":
        turn();
        break;
      case "Equal":
        manualZoom(1.25);
        break;
      case "Minus":
        manualZoom(0.8);
        break;
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown":
        interrupt();
        rotateCamera(
          e.code === "ArrowLeft" ? -0.1 : e.code === "ArrowRight" ? 0.1 : 0,
          e.code === "ArrowUp" ? 0.1 : e.code === "ArrowDown" ? -0.1 : 0,
        );
        redraw();
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  window.addEventListener("keydown", keydown);
  return {
    home,
    turn,
    zoom: manualZoom,
    toggle: () => spinning(!spin),
    dispose() {
      disposed = true;
      updateHover();
      cancelAnimationFrame(frame);
      resize.disconnect();
      theme.disconnect();
      window.removeEventListener("keydown", keydown);
      canvas.onwheel =
        canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onpointerup =
        canvas.onpointerleave =
        canvas.onpointercancel =
          null;
      sheets.clear();
      original = null;
    },
  };
}
