import { color, oklch } from '../src/color.ts';
import {
  actions,
  button,
  checkbox,
  folder,
  fps,
  number,
  panel,
  search,
  select,
  text,
} from '../src/index.ts';

const params = {
  speed: 1,
  size: 40,
  label: 'vippa',
  visible: true,
  shape: 'circle',
  tint: 'oklch(0.7 0.15 200)',
};

const p = panel({ title: 'vippa demo' });
number(p, params, 'speed', { min: 0, max: 5 });
number(p, params, 'size');
text(p, params, 'label');
checkbox(p, params, 'visible');
select(p, params, 'shape', { options: ['circle', 'square'] });
const style = folder(p, 'Style');
color(style, params, 'tint', { spaces: [oklch] });

// A larger set, to try search with many controls.
const sim: Record<string, number> = {};
for (const group of ['Emitter', 'Physics', 'Render']) {
  const f = folder(p, group, { open: false });
  for (const name of [
    'rate',
    'spread',
    'lifetime',
    'drag',
    'gravity',
    'noise',
    'scale',
    'opacity',
  ]) {
    const key = `${group.toLowerCase()} ${name}`;
    sim[key] = 0.5;
    number(f, sim, key, { min: 0, max: 1, label: name });
  }
}

const more = folder(p, 'More', { open: false });
const extra = {
  notes: 'Multi-line text\nfor longer values',
  quality: 2,
  locked: 0.4,
  shuffle() {
    params.speed = Math.round(Math.random() * 50) / 10;
    p.refresh();
  },
};
text(more, extra, 'notes', { multiline: true });
select(more, extra, 'quality', { options: { Low: 1, Medium: 2, High: 3 } });
number(more, extra, 'locked', { min: 0, max: 1, label: 'locked (disabled)' }).disable();
button(more, extra, 'shuffle', { label: 'Shuffle speed' });

fps(p);
actions(p);
search(p);

const canvas = document.querySelector<HTMLCanvasElement>('#stage');
const readout = document.querySelector<HTMLParagraphElement>('#readout');
const lastKey = document.querySelector<HTMLSpanElement>('#lastkey');
const g = canvas?.getContext('2d');

window.addEventListener('keydown', (event) => {
  if (lastKey) lastKey.textContent = event.key;
});

let angle = 0;
function frame(): void {
  angle += params.speed * 0.02;
  if (canvas && g) {
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (params.visible) {
      const x = canvas.width / 2 + Math.cos(angle) * 100;
      const y = canvas.height / 2 + Math.sin(angle) * 100;
      g.fillStyle = params.tint;
      g.beginPath();
      if (params.shape === 'circle') g.arc(x, y, params.size / 2, 0, Math.PI * 2);
      else g.rect(x - params.size / 2, y - params.size / 2, params.size, params.size);
      g.fill();
      g.fillStyle = '#fff';
      g.fillText(params.label, x - params.size / 2, y + params.size / 2 + 14);
    }
  }
  if (readout) readout.textContent = JSON.stringify(params);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
