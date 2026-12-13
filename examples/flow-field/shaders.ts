// WebGL2 shaders for the demo. Particle state lives in a float texture, one texel per
// particle: x and y (0..1 across the screen), seconds of life left, and 1 if it was just
// respawned (so no trail segment is drawn from its old position).

/** A triangle that covers the whole viewport, from gl_VertexID alone. */
export const FULLSCREEN = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Moves every particle one step along the field, or respawns it. */
export const UPDATE = `#version 300 es
precision highp float;
uniform sampler2D uState;
uniform float uTime, uDt, uSpeed, uDetail, uTwist, uMorph, uAspect;
uniform int uShape;   // 0 flow, 1 orbit, 2 vortex, 3 smoke
uniform int uReset;  // 0 none, 1 respawn everywhere, 2 burst from the center
uniform vec4 uPhase;
uniform vec2 uWind;   // the pattern's drift: direction times strength, in screen heights per second
uniform vec3 uVortex[5];
out vec4 o;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Smooth value noise and three octaves of it, for the smoke shape.
float vnoise(vec2 x) {
  vec2 i = floor(x), f = fract(x), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), u.x), u.y);
}
float fbm(vec2 x) {
  return vnoise(x) * 0.55 + vnoise(x * 2.03 + 17.0) * 0.3 + vnoise(x * 4.01 + 41.0) * 0.15;
}

float angle(vec2 q) {
  float s = uDetail, t = uTime;
  // Wind slides the waves and the smoke across the screen. Orbit's center and the vortex
  // points stay put; only the waves on top of them drift.
  vec2 w = q - vec2(uWind.x / uAspect, uWind.y) * t;
  float wave = sin(w.x * s * 3.0 + uPhase.x + t * uMorph)
             + sin(w.y * s * 2.3 + uPhase.y - t * uMorph * 0.7)
             + sin((w.x + w.y) * s * 1.7 + uPhase.z) * 0.6
             + cos((w.x - w.y) * s * 2.9 + uPhase.w + t * uMorph * 0.4) * 0.4;
  if (uShape == 0) return wave * uTwist;
  if (uShape == 1) return atan(q.y - 0.5, (q.x - 0.5) * uAspect) + 1.5707963 + wave * uTwist * 0.35;
  if (uShape == 3) {
    // Curl noise: the field turns around the noise's contours, with no sources or sinks.
    // Morph churns it in place, by summing two layers that slide in opposite directions, so
    // their motion cancels out.
    vec2 n = vec2(w.x * uAspect, w.y) * s * 2.0 + uPhase.xy * 3.0;
    vec2 m = vec2(t * uMorph * 0.15);
    float e = 0.01;
    vec2 a = n + m, b = n - m + 37.0;
    vec2 c = vec2(
      fbm(a + vec2(0, e)) - fbm(a - vec2(0, e)) + fbm(b + vec2(0, e)) - fbm(b - vec2(0, e)),
      fbm(a - vec2(e, 0)) - fbm(a + vec2(e, 0)) + fbm(b - vec2(e, 0)) - fbm(b + vec2(e, 0)));
    return atan(c.y, c.x) + wave * uTwist * 0.1;
  }
  vec2 v = vec2(0.0);
  for (int i = 0; i < 5; i++) {
    vec2 d = vec2((q.x - uVortex[i].x) * uAspect, q.y - uVortex[i].y);
    v += vec2(-d.y, d.x) * uVortex[i].z / (dot(d, d) + 0.01);
  }
  return atan(v.y, v.x) + wave * uTwist * 0.25;
}

void main() {
  ivec2 id = ivec2(gl_FragCoord.xy);
  vec4 p = texelFetch(uState, id, 0);
  vec2 seed = vec2(id) + fract(uTime * 0.618) * 997.0;
  float r1 = hash(seed), r2 = hash(seed + 17.0), r3 = hash(seed + 41.0);
  float life = 0.6 + r3 * 3.4;
  if (uReset == 2) {
    float a = r1 * 6.2831853, d = sqrt(r2) * 0.06;
    o = vec4(0.5 + cos(a) * d / uAspect, 0.5 + sin(a) * d, life, 1.0);
    return;
  }
  if (uReset == 1) { o = vec4(r1, r2, life, 1.0); return; }
  float a = angle(p.xy);
  p.xy += vec2(cos(a) / uAspect, sin(a)) * uSpeed * 0.1 * uDt;
  p.z -= uDt;
  if (uShape == 2) {
    float near = 1.0;
    for (int i = 0; i < 5; i++)
      near = min(near, length(vec2((p.x - uVortex[i].x) * uAspect, p.y - uVortex[i].y)));
    p.z -= uDt * 12.0 * max(0.0, 1.0 - near / 0.1);
  }
  if ( p.z < 0.0 || any(lessThan(p.xy, vec2(0.0))) || any(greaterThan(p.xy, vec2(1.0)))) {
    o = vec4(r1, r2, life, 1.0);
  } else {
    o = vec4(p.xyz, 0.0);
  }
}`;

/** Six vertices per particle: a quad along its last step (a line), or around it (a dot). */
export const PARTICLE_VS = `#version 300 es
precision highp float;
uniform sampler2D uPrev, uCur, uPalette;
uniform int uSide, uDots;
uniform vec2 uRes;
uniform float uWidth, uOffset, uGain;
out vec4 vColor;
out vec2 vLocal;
const vec2 Q[6] = vec2[6](vec2(0, -1), vec2(1, -1), vec2(1, 1), vec2(0, -1), vec2(1, 1), vec2(0, 1));

void main() {
  int i = gl_VertexID / 6;
  ivec2 id = ivec2(i % uSide, i / uSide);
  vec4 cur = texelFetch(uCur, id, 0);
  vec2 b = cur.xy * uRes;
  vec2 a = cur.w > 0.5 ? b : texelFetch(uPrev, id, 0).xy * uRes;
  vec2 q = Q[gl_VertexID % 6];
  vec2 pos;
  if (uDots == 1) {
    vLocal = vec2(q.x * 2.0 - 1.0, q.y);
    pos = b + vLocal * uWidth;
  } else {
    vec2 d = b - a;
    float len = length(d);
    vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
    vec2 n = vec2(-dir.y, dir.x);
    pos = mix(a - dir * uWidth * 0.5, b + dir * uWidth * 0.5, q.x) + n * q.y * uWidth * 0.5;
    vLocal = vec2(0.0, q.y);
  }
  // Fade out over the last half second of life; color comes from position plus the cycle.
  float alpha = smoothstep(0.0, 0.5, cur.z) * uGain;
  vColor = vec4(texture(uPalette, vec2(fract((cur.x + cur.y) * 0.5 + uOffset), 0.5)).rgb, alpha);
  gl_Position = vec4(pos.x / uRes.x * 2.0 - 1.0, 1.0 - pos.y / uRes.y * 2.0, 0.0, 1.0);
}`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vLocal;
out vec4 o;
void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;
  float a = vColor.a * (1.0 - smoothstep(0.5, 1.0, r));
  o = vec4(vColor.rgb * a, a);
}`;

/** Pulls the whole picture toward the background color, which is what makes trails. */
export const FADE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 o;
void main() { o = vec4(uColor.rgb * uColor.a, uColor.a); }`;
