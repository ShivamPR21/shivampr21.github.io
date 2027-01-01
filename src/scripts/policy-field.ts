const fields = document.querySelectorAll<HTMLElement>('[data-policy-field]');

for (const root of fields) {
  const canvas = root.querySelector('canvas');
  const status = root.querySelector<HTMLElement>('.field-status');
  const plate = root.querySelector<SVGSVGElement>('.field-fallback');
  if (!canvas || !status || !plate) continue;
  let fieldCanvas = canvas;
  const fieldStatus = status;
  const viewBox = plate.viewBox.baseVal;
  // Both renderers follow the exact axes and rotations printed on the plate.
  const orbits = Array.from(plate.querySelectorAll('ellipse'), (ellipse) => {
    const { a, b } = ellipse.transform.baseVal.getItem(0).matrix;
    return [ellipse.rx.baseVal.value, ellipse.ry.baseVal.value, a, b];
  });

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, strength: 0, active: false };
  let visible = true;
  let scale = 1;

  root.addEventListener('pointermove', (event) => {
    const rect = fieldCanvas.getBoundingClientRect();
    const ratio = Math.min(rect.width / viewBox.width, rect.height / viewBox.height);
    pointer.tx = (event.clientX - rect.left - rect.width / 2) / ratio;
    pointer.ty = (event.clientY - rect.top - rect.height / 2) / ratio;
    pointer.active = true;
  }, { passive: true });

  root.addEventListener('pointerleave', () => {
    pointer.active = false;
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  }, { rootMargin: '120px' }).observe(root);

  function animate(draw: (time: number) => void) {
    const caption = root.querySelector('figcaption p');
    if (!reduced && caption) caption.textContent = 'Move through the field to redirect nearby particles.';
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      if (visible && !document.hidden) {
        pointer.x += (pointer.tx - pointer.x) * .08;
        pointer.y += (pointer.ty - pointer.y) * .08;
        pointer.strength += (Number(pointer.active) - pointer.strength) * .08;
        draw((now - start) / 1000);
      }
      frame = requestAnimationFrame(tick);
    };
    const resize = new ResizeObserver(() => {
      const rect = fieldCanvas.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, innerWidth < 720 ? 1.25 : 1.75);
      fieldCanvas.width = Math.max(1, Math.round(rect.width * dpr));
      fieldCanvas.height = Math.max(1, Math.round(rect.height * dpr));
      scale = Math.min(fieldCanvas.width / viewBox.width, fieldCanvas.height / viewBox.height);
      if (reduced) draw(0);
    });
    resize.observe(fieldCanvas);
    if (!reduced) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }

  const shader = /* wgsl */ `
    struct Uniforms {
      resolution: vec2f,
      time: f32,
      scale: f32,
      pointer: vec2f,
      intensity: f32,
      orbits: array<vec4f, ${orbits.length}>,
    }
    @group(0) @binding(0) var<uniform> u: Uniforms;

    struct Output {
      @builtin(position) position: vec4f,
      @location(0) local: vec2f,
      @location(1) color: vec3f,
      @location(2) energy: f32,
    }

    fn hash(n: f32) -> f32 { return fract(sin(n * 91.3458) * 47453.5453); }
    @vertex fn vs(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Output {
      let corners = array<vec2f, 6>(
        vec2f(-1., -1.), vec2f(1., -1.), vec2f(-1., 1.),
        vec2f(-1., 1.), vec2f(1., -1.), vec2f(1., 1.)
      );
      let id = f32(instance);
      let orbit = u.orbits[instance % ${orbits.length}u];
      let t = hash(id + 3.1) * 6.283185 + u.time * (.06 + hash(id) * .18);
      let axes = orbit.xy * vec2f(cos(t), sin(t));
      var p = mat2x2f(orbit.zw, vec2f(-orbit.w, orbit.z)) * axes;
      let delta = u.pointer - p;
      p += delta * u.intensity * smoothstep(0., 140., 140. - length(delta));
      let weight = pow(hash(id * 3.2), 12.);
      let corner = corners[vertex] * (1.4 + weight * 3.4);
      var out: Output;
      out.position = vec4f((p + corner) * u.scale * vec2f(2., -2.) / u.resolution, 0., 1.);
      out.local = corners[vertex];
      let group = hash(id * 8.7);
      out.color = select(select(vec3f(.07, .29, .3), vec3f(.84, .26, .06), group > .45), vec3f(.89, .54, .07), group > .84);
      out.energy = .38 + .62 * weight;
      return out;
    }

    @fragment fn fs(in: Output) -> @location(0) vec4f {
      let d = length(in.local);
      let alpha = (1. - smoothstep(.56, 1., d)) * in.energy;
      return vec4f(in.color, alpha);
    }
  `;

  async function webgpu() {
    const gpu = (navigator as Navigator & { gpu?: any }).gpu;
    if (!gpu) throw new Error('WebGPU unavailable');
    const adapter = await gpu.requestAdapter({ powerPreference: 'low-power' });
    if (!adapter) throw new Error('No compatible adapter');
    const device = await adapter.requestDevice();
    const context = fieldCanvas.getContext('webgpu') as any;
    if (!context) throw new Error('No WebGPU canvas context');

    const format = gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'premultiplied' });
    const module = device.createShaderModule({ code: shader });
    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: {
        module,
        entryPoint: 'fs',
        targets: [{
          format,
          blend: {
            color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
    });
    // The vec4 array starts on a 16-byte boundary after seven floats and padding.
    const uniform = device.createBuffer({ size: 32 + orbits.length * 16, usage: 0x40 | 0x08 });
    device.queue.writeBuffer(uniform, 32, new Float32Array(orbits.flat()));
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniform } }],
    });
    const concurrency = navigator.hardwareConcurrency || 4;
    const particles = innerWidth < 720 ? 480 : concurrency >= 8 ? 1500 : 900;
    fieldStatus.textContent = reduced ? 'WebGPU / still field' : `WebGPU / ${particles.toLocaleString('en-US', { notation: 'compact' })} agents`;
    root.classList.add('is-gpu');

    const stop = animate((time) => {
      const data = new Float32Array([
        fieldCanvas.width, fieldCanvas.height, time, scale,
        pointer.x, pointer.y, pointer.strength,
      ]);
      device.queue.writeBuffer(uniform, 0, data);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: context.getCurrentTexture().createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: 'clear', storeOp: 'store',
        }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(6, particles);
      pass.end();
      device.queue.submit([encoder.finish()]);
    });
    device.lost.then(() => {
      stop();
      root.classList.remove('is-gpu');
      canvasFallback();
    });
  }

  function canvasFallback() {
    // A canvas bound to WebGPU cannot subsequently create a 2D context.
    const fallback = fieldCanvas.cloneNode() as HTMLCanvasElement;
    fieldCanvas.replaceWith(fallback);
    fieldCanvas = fallback;
    const context = fieldCanvas.getContext('2d');
    if (!context) return;
    const points = Array.from({ length: innerWidth < 720 ? 300 : 600 }, (_, index) => ({
      orbit: orbits[index % orbits.length],
      phase: index * 2.39996,
      speed: .06 + (index * .137 % 1) * .18,
      radius: index % 13 === 0 ? 3.4 : 1.4,
      color: index % 7 === 0 ? '#e48a12' : index % 2 === 0 ? '#d64310' : '#124a4d',
    }));
    fieldStatus.textContent = reduced ? 'still field' : `${points.length} agents`;
    root.classList.add('is-canvas');
    animate((time) => {
      context.resetTransform();
      context.clearRect(0, 0, fieldCanvas.width, fieldCanvas.height);
      context.translate(fieldCanvas.width / 2, fieldCanvas.height / 2);
      context.scale(scale, scale);
      for (const point of points) {
        const [rx, ry, c, s] = point.orbit;
        const t = point.phase + time * point.speed;
        const u = rx * Math.cos(t), v = ry * Math.sin(t);
        const x = u * c - v * s, y = u * s + v * c;
        const dx = pointer.x - x, dy = pointer.y - y;
        const k = Math.max(0, 1 - Math.hypot(dx, dy) / 140);
        const influence = pointer.strength * k * k * (3 - 2 * k);
        context.globalAlpha = point.radius > 2 ? 1 : .55;
        context.fillStyle = point.color;
        context.beginPath();
        context.arc(x + dx * influence, y + dy * influence, point.radius, 0, 2 * Math.PI);
        context.fill();
      }
    });
  }

  webgpu().catch(canvasFallback);
}
