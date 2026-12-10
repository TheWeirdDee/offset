'use client'
import { useEffect, useRef } from 'react'

/**
 * Offset is named after a printing process, so its pictures are printed: each is a simple grey drawing
 * (a "plate") turned into ink dots by a small shader. Red in a plate is the first ink, green the second.
 */
type Plate = 'naira' | 'rate' | 'swap' | 'queue' | 'tag' | 'month' | 'ground'
type Draw = (x: CanvasRenderingContext2D, w: number, h: number, data: number[]) => void

const one = (v: number) => `rgb(${Math.round(v * 255)},0,0)`
const two = (v: number) => `rgb(0,${Math.round(v * 255)},0)`
const fade = (x: CanvasRenderingContext2D, from: [number, number], to: [number, number], ink: typeof one, ...stops: number[]) => {
  const g = x.createLinearGradient(...from, ...to)
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), ink(s)))
  return g
}
const shape = (x: CanvasRenderingContext2D, points: [number, number][]) => {
  x.beginPath()
  points.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)))
  x.closePath()
  x.fill()
}
const PLATES: Record<Plate, Draw> = {
  naira(x, w, h) {
    const s = Math.min(w * 0.8, h * 0.84)
    x.translate(w / 2, h / 2)
    const t = s * 0.17, hw = s * 0.36, hh = s * 0.5
    x.fillStyle = fade(x, [0, -hh], [0, hh], one, 0.95, 0.5, 0.85)
    x.fillRect(-hw, -hh, t, s)
    x.fillStyle = fade(x, [0, -hh], [0, hh], one, 0.45, 0.95, 0.6)
    x.fillRect(hw - t, -hh, t, s)
    x.fillStyle = fade(x, [-hw, -hh], [hw, hh], one, 0.2, 0.75, 0.2)
    shape(x, [[-hw + t, -hh], [-hw + t * 1.2, -hh], [hw - t, hh], [hw - t * 1.2, hh], [-hw + t * 0.4, -hh]])
    shape(x, [[-hw, -hh], [-hw + t * 1.15, -hh], [hw, hh], [hw - t * 1.15, hh]])
    x.fillStyle = fade(x, [-s / 2, 0], [s / 2, 0], two, 0.3, 0.95, 0.35)
    x.fillRect(-s * 0.52, -s * 0.13, s * 1.04, s * 0.085)
    x.fillRect(-s * 0.52, s * 0.05, s * 1.04, s * 0.085)
  },
  // The Central Bank's own figures for the year.
  rate(x, w, h, data) {
    if (data.length < 2) return
    const lo = Math.min(...data), hi = Math.max(...data)
    const at = (i: number): [number, number] => [(i / (data.length - 1)) * w, h * (0.16 + 0.56 * (1 - (data[i]! - lo) / (hi - lo || 1)))]
    x.fillStyle = fade(x, [0, h * 0.1], [0, h], one, 0.85, 0.38, 0.04)
    shape(x, [[0, h], ...data.map((_, i) => at(i)), [w, h]])
    x.strokeStyle = two(0.95)
    x.lineWidth = Math.max(3, h * 0.02)
    x.beginPath()
    data.forEach((_, i) => x.lineTo(...at(i)))
    x.stroke()
  },
  // One token over another: what you gave up and what you got.
  swap(x, w, h) {
    const r = Math.min(w * 0.27, h * 0.38)
    const coin = (cx: number, cy: number, ink: typeof one) => {
      const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r)
      g.addColorStop(0, ink(0.25)); g.addColorStop(0.8, ink(0.8)); g.addColorStop(1, ink(0.95))
      x.fillStyle = g
      x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill()
    }
    coin(w * 0.38, h * 0.46, one)
    coin(w * 0.62, h * 0.54, two)
  },
  // First in, first out: the oldest purchase leaves the pile.
  queue(x, w, h) {
    const n = 5, bw = w * 0.5, bh = h * 0.12, gap = h * 0.05
    for (let i = 0; i < n; i++) {
      const y = h * 0.1 + i * (bh + gap), out = i === n - 1
      x.fillStyle = out ? two(0.95) : one(0.28 + i * 0.16)
      x.fillRect(out ? w * 0.4 : w * 0.12, y, bw, bh)
    }
  },
  // A price tag with nothing written on it.
  tag(x, w, h) {
    x.translate(w / 2, h / 2)
    x.rotate(-0.3)
    const a = Math.min(w * 0.36, h * 0.62), b = a * 0.52
    x.fillStyle = fade(x, [-a, 0], [a, 0], one, 0.95, 0.5, 0.75)
    shape(x, [[-a, 0], [-a * 0.55, -b], [a, -b], [a, b], [-a * 0.55, b]])
    x.globalCompositeOperation = 'source-over'
    x.fillStyle = '#000'
    x.beginPath(); x.arc(-a * 0.58, 0, a * 0.11, 0, 7); x.fill()
    x.font = `800 ${b * 1.5}px sans-serif`
    x.textAlign = 'center'; x.textBaseline = 'middle'
    x.fillText('?', a * 0.27, b * 0.06)
  },
  // Four weeks. Banks shut on the last two days of each, so nothing is printed there.
  month(x, w, h) {
    const c = w / 8.2, v = h / 5
    for (let i = 0; i < 28; i++) {
      const off = i % 7 > 4
      x.fillStyle = off ? two(0.3) : one(0.5 + 0.45 * ((i * 7) % 5) / 5)
      x.beginPath(); x.arc(c * (1.1 + (i % 7)), v * (1 + Math.floor(i / 7)), Math.min(c, v) * (off ? 0.3 : 0.4), 0, 7); x.fill()
    }
  },
  ground(x, w, h) {
    x.fillStyle = fade(x, [0, 0], [w, h], one, 0.1, 0.5, 0.95)
    x.fillRect(0, 0, w, h)
  },
}

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'
const FRAG = `precision highp float;
uniform sampler2D plate; uniform vec2 size, mouse; uniform float time, cell, drift; uniform vec3 inkA, inkB;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float dots(vec2 p, float angle, vec2 ink){
  float s = sin(angle), c = cos(angle); mat2 R = mat2(c, -s, s, c);
  vec2 q = R * p / cell, id = floor(q) + .5, mid = (id * R) * cell, uv = mid / size, at = mid / size.y;
  vec2 bend = vec2(noise(at*3. + time*.12), noise(at*3. + 9. - time*.1)) - .5;
  float v = dot(texture2D(plate, uv + bend * .03 * drift).rg, ink);
  float flow = noise(at*2.2 + bend*1.6 - time*.1);
  v *= mix(1., .12 + 1.5*flow*flow + .2*flow, drift);
  vec2 away = (mid - mouse) / size.y;
  v += .35 * v * exp(-dot(away, away) * 30.);
  float r = .06 + .68 * pow(clamp(v, 0., 1.), .6);
  // Dots are cut off at the drawing's own edge, as a printer's knife would.
  float edge = smoothstep(.0, .12, dot(texture2D(plate, p / size).rg, ink));
  return edge * step(.015, v) * (1. - smoothstep(r - .09, r + .09, length(q - id)));
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float a = dots(p, .26, vec2(1,0)), b = dots(p, .79, vec2(0,1)), o = max(a, b);
  vec3 c = mix(mix(inkA, inkB, b), inkA * inkB, a * b * .6);
  gl_FragColor = vec4(c * o, o);
}`

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
const NONE: number[] = []

export function Halftone({ plate, ink, ink2 = ink, cell = 7, drift = 1, data = NONE, className = '' }: { plate: Plate; ink: string; ink2?: string; cell?: number; drift?: number; data?: number[]; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const series = data.join()
  useEffect(() => {
    const canvas = ref.current!
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' })
    if (!gl) return // the page reads the same without its pictures
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const p = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(p)
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
    const u = (n: string) => gl.getUniformLocation(prog, n)
    const uTime = u('time'), uMouse = u('mouse')
    gl.uniform3fv(u('inkA'), rgb(ink))
    gl.uniform3fv(u('inkB'), rgb(ink2))
    gl.uniform1f(u('drift'), drift)

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0, last = 0, seen = false
    const mouse = [-1e4, -1e4]
    const draw = (t: number) => {
      gl.uniform1f(uTime, still ? 4 : t / 1000)
      gl.uniform2f(uMouse, mouse[0]!, mouse[1]!)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const loop = (t: number) => {
      if (t - last > 33) draw((last = t)) // 30 a second is plenty for ink
      frame = seen && !still ? requestAnimationFrame(loop) : 0
    }
    const scale = () => Math.min(devicePixelRatio || 1, 2)
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      const d = scale()
      canvas.width = Math.round(w * d)
      canvas.height = Math.round(h * d)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(u('size'), canvas.width, canvas.height)
      gl.uniform1f(u('cell'), cell * d)
      const art = document.createElement('canvas')
      art.width = Math.round(w)
      art.height = Math.round(h)
      const x = art.getContext('2d')!
      x.fillStyle = '#000'
      x.fillRect(0, 0, w, h)
      x.globalCompositeOperation = 'lighter'
      PLATES[plate](x, w, h, series ? series.split(',').map(Number) : [])
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art)
      draw(performance.now())
    }
    const resize = new ResizeObserver(fit)
    resize.observe(canvas)
    const view = new IntersectionObserver(([e]) => {
      seen = e!.isIntersecting
      if (seen && !frame && !still) frame = requestAnimationFrame(loop)
    })
    view.observe(canvas)
    const move = (e: PointerEvent) => {
      if (!seen || e.pointerType !== 'mouse') return
      const b = canvas.getBoundingClientRect(), d = scale()
      mouse[0] = (e.clientX - b.left) * d
      mouse[1] = (e.clientY - b.top) * d
    }
    addEventListener('pointermove', move, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      view.disconnect()
      removeEventListener('pointermove', move)
    }
  }, [plate, ink, ink2, cell, drift, series])
  return <canvas ref={ref} className={`halftone ${className}`} aria-hidden="true" />
}
