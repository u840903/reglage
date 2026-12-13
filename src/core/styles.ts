const sheets = new Map<string, CSSStyleSheet>();
const adopted = new WeakMap<ShadowRoot, Set<string>>();

/** Adopts the sheet `id` into `root` once, creating and caching it on first use. */
export function adopt(root: ShadowRoot, id: string, cssText: string): void {
  let ids = adopted.get(root);
  if (!ids) {
    ids = new Set();
    adopted.set(root, ids);
  }
  if (ids.has(id)) return;
  let sheet = sheets.get(id);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(cssText);
    sheets.set(id, sheet);
  }
  ids.add(id);
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

export const BASE_CSS: string = `:host{all:initial;display:block}
[hidden]{display:none!important}
.rg-panel{all:initial;color-scheme:var(--vippa-scheme,dark);--bg:var(--vippa-bg,light-dark(#fff,#1c1c1e));--fg:var(--vippa-fg,light-dark(#1c1c1e,#f2f2f2));--mu:var(--vippa-muted,light-dark(#6e6e73,#98989d));--a:var(--vippa-accent,light-dark(#3f3f46,#d4d4d8));--f:var(--vippa-input-bg,light-dark(#f2f2f4,#2a2a2d));--l:var(--vippa-border,light-dark(#e5e5ea,#2f2f33));--r:var(--vippa-radius,12px);display:block;box-sizing:border-box;width:var(--vippa-width,260px);font:400 11.5px/1.3 var(--vippa-font,system-ui,sans-serif);color:var(--fg);background:var(--bg);border-radius:var(--r);box-shadow:0 24px 48px -12px #0007,0 0 0 1px #0000000f;-webkit-font-smoothing:antialiased;overflow:hidden}
.rg-fixed{max-height:calc(100vh - 16px);overflow:auto;scrollbar-width:thin}
summary{display:flex;align-items:center;gap:2px;cursor:pointer;list-style:none;padding:0 12px;height:32px;user-select:none;font-size:12px;font-weight:500}
summary::-webkit-details-marker{display:none}
summary>span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
summary::after{content:"";flex:none;width:20px;height:20px;margin-right:-4px;background:linear-gradient(var(--fg) 0 0) 50%/10px 1.5px no-repeat,linear-gradient(var(--fg) 0 0) 50%/1.5px 10px no-repeat}
details[open]>summary::after{background-size:10px 1.5px,0 0}
.rg-panel>summary{height:36px;font-size:12.5px;font-weight:600}
:focus-visible{outline:2px solid var(--a);outline-offset:-2px}
.rg-children{display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;padding:0 12px 10px}
.rg-children>*{grid-column:span 2}
.rg-row{box-sizing:border-box;display:flex;align-items:center;gap:8px;min-height:var(--vippa-row-height,24px);min-width:0}
.rg-row>label,.rg-row>span{flex:0 0 var(--vippa-label-width,38%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mu)}
.rg-widget{flex:1;display:flex;align-items:center;gap:6px;min-width:0}
.rg-disabled{opacity:.4;pointer-events:none}
input,select,textarea,button{box-sizing:border-box;font:inherit;color:inherit;margin:0;min-width:0}
input[type=text],input[type=search],textarea,select{width:100%;height:22px;background:var(--f);border:1px solid transparent;border-radius:5px;padding:0 7px;text-overflow:ellipsis}
:is(input[type=text],input[type=search],textarea,select):focus{outline:0;border-color:var(--a)}
input[type=range]{border-radius:5px}
input[type=range]::-webkit-slider-thumb{appearance:none;width:10px;height:10px;margin-top:-4px;border-radius:50%;background:var(--fg);box-shadow:0 0 0 2px var(--bg)}
input[type=range]::-moz-range-thumb{width:10px;height:10px;border:0;border-radius:50%;background:var(--fg);box-shadow:0 0 0 2px var(--bg)}
canvas{border-radius:5px}
.rg-search{position:relative;display:flex;padding:0 12px 8px}
.rg-search input{padding-left:24px}
.rg-search::before,.rg-search::after{content:"";position:absolute;border:solid var(--mu);pointer-events:none}
.rg-search::before{left:20px;top:6px;width:6px;height:6px;border-width:1.5px;border-radius:50%}
.rg-search::after{left:28px;top:15px;width:3px;border-width:1.5px 0 0;rotate:45deg}
.rg-empty{padding:0 12px 10px;color:var(--mu)}
`;
