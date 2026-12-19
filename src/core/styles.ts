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

export const BASE_CSS: string = `:host{all:initial;display:block;--r:var(--vippa-radius,12px)}
[hidden]{display:none!important}
.rg-panel{all:initial;color-scheme:var(--vippa-scheme,dark);--bg:var(--vippa-bg,light-dark(#fff,#1c1c1e));--fg:var(--vippa-fg,light-dark(#1c1c1e,#f2f2f2));--mu:var(--vippa-muted,light-dark(#6e6e73,#98989d));--a:var(--vippa-accent,light-dark(#3f3f46,#d4d4d8));--f:var(--vippa-input-bg,light-dark(#f2f2f4,#ffffff0d));--l:var(--vippa-border,light-dark(#e5e5ea,#ffffff1a));--hh:36px;--in:var(--vippa-inset,light-dark(#0000000d,#00000040));--h:var(--vippa-row-height,24px);--hd:linear-gradient(var(--vippa-header-bg,light-dark(#00000008,#ffffff0a)) 0 0),var(--bg);display:block;box-sizing:border-box;width:var(--vippa-width,260px);font:400 11.5px/1.3 var(--vippa-font,system-ui,sans-serif);color:var(--fg);background:var(--bg);border-radius:var(--r);box-shadow:0 8px 16px -8px #0007,0 0 0 1px #0000000f;-webkit-font-smoothing:antialiased;overflow:clip}
summary{display:flex;align-items:center;gap:2px;cursor:pointer;list-style:none;padding:0 12px;height:32px;user-select:none;font-size:12px;font-weight:500}
summary::-webkit-details-marker{display:none}
summary>span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
summary::after{content:"";flex:none;width:20px;height:20px;margin-right:-2px;background:linear-gradient(var(--mu) 0 0) 50%/10px 1.5px no-repeat,linear-gradient(var(--mu) 0 0) 50%/1.5px 10px no-repeat}
details[open]>summary::after{background-size:10px 1.5px,0 0}
.rg-fixed>summary{position:sticky;top:0;z-index:1;border-radius:var(--r) var(--r) 0 0}
.rg-panel>summary{height:var(--hh);font-size:12.5px;font-weight:600;background:var(--hd)}
:focus-visible{outline:2px solid var(--a);outline-offset:-2px}
.rg-children{display:flex;flex-direction:column}
.rg-row{display:flex;gap:8px;padding:2px 10px;min-width:0}
.rg-panel>.rg-children{background:var(--hd)}
.rg-panel>.rg-children>.rg-row{margin-left:6px;background:var(--in)}
.rg-panel>.rg-children>.rg-row:first-child,.rg-panel>.rg-children>:not(.rg-row)+.rg-row{padding-top:9px;border-top-left-radius:8px}
.rg-panel>.rg-children>.rg-row:is(:last-child,:has(+:not(.rg-row))){padding-bottom:9px;border-bottom-left-radius:8px}
.rg-panel>.rg-children>.rg-row:last-child{margin-bottom:6px}
.rg-row>label{flex:0 0 var(--vippa-label-width,38%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:var(--h);color:var(--mu)}
.rg-widget{flex:1;display:flex;align-items:center;gap:6px;min-width:0;min-height:var(--h)}
.rg-disabled{opacity:.4;pointer-events:none}
.rg-driven>label{color:var(--a)}
input,select,textarea,button{box-sizing:border-box;font:inherit;color:inherit;margin:0;min-width:0}
input[type=text],input[type=search],textarea,select{width:100%;height:22px;background:var(--f);border:1px solid var(--l);border-radius:6px;padding:0 7px;text-overflow:ellipsis}
:is(input[type=text],input[type=search],textarea,select):focus{outline:0;border-color:var(--a)}
input[type=range]{border-radius:5px}
input[type=range]::-webkit-slider-thumb{appearance:none;width:10px;height:10px;margin-top:-4px;border:2px solid var(--fg);border-radius:50%;box-sizing:border-box;background:var(--rg-thumb,var(--a))}
input[type=range]::-moz-range-thumb{width:10px;height:10px;border:2px solid var(--fg);border-radius:50%;box-sizing:border-box;background:var(--rg-thumb,var(--a))}
canvas{border-radius:5px}
`;
