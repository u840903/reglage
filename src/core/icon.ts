/**
 * An icon as a list of SVG elements, each a tag and its attributes, drawn in a 24×24 box with
 * a 2px stroke in the text color. This is the format of the `lucide` package, so any of its
 * icons can be used as it is (`import { Waves } from 'lucide'`), and only the icons you
 * import end up in your bundle.
 */
export type IconNode = [tag: string, attrs: Record<string, string | number | undefined>][];

const NS = 'http://www.w3.org/2000/svg';

/**
 * Draws `node` as an `<svg>` for the `icon` option of `panel` and `folder`:
 * `folder(p, 'Motion', { icon: icon(Waves) })`.
 */
export function icon(node: IconNode): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'rg-icon');
  // Sized here, not in the panel's styles, so panels without icons don't carry the rule.
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.style.cssText = 'flex:none;margin-right:6px;color:var(--mu)';
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of node) {
    const el = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attrs)) {
      if (value !== undefined && name !== 'key') el.setAttribute(name, String(value));
    }
    svg.append(el);
  }
  return svg;
}
