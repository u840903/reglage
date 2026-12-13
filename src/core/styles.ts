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
.rg-panel{all:initial;color-scheme:var(--vippa-scheme,dark);--bg:var(--vippa-bg,light-dark(#fff,#1c1c1e));--fg:var(--vippa-fg,light-dark(#1c1c1e,#f2f2f2));--mu:var(--vippa-muted,light-dark(#6e6e73,#98989d));--a:var(--vippa-accent,#ffd60a);--f:var(--vippa-input-bg,light-dark(#f2f2f4,#2a2a2d));--l:var(--vippa-border,light-dark(#e5e5ea,#2f2f33));--r:var(--vippa-radius,16px);display:block;box-sizing:border-box;width:var(--vippa-width,300px);font:400 13px/1.3 var(--vippa-font,Inter,ui-sans-serif,system-ui,sans-serif);color:var(--fg);background:var(--bg);border-radius:var(--r);box-shadow:0 24px 48px -12px #0007,0 0 0 1px #0000000f;-webkit-font-smoothing:antialiased;overflow:hidden}
.rg-fixed{max-height:calc(100vh - 16px);overflow:auto;scrollbar-width:thin}
summary{display:flex;align-items:center;justify-content:space-between;cursor:pointer;list-style:none;padding:0 16px;height:48px;user-select:none;font-size:15px}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";font:300 22px/1 system-ui;color:var(--fg)}
details[open]>summary::after{content:"\\2212"}
.rg-panel>summary{height:54px;font-size:16px;font-weight:500}
:focus-visible{outline:2px solid var(--a);outline-offset:-2px}
.rg-children{display:grid;grid-template-columns:1fr 1fr;gap:12px 10px;padding:0 16px 16px}
.rg-children>*{grid-column:span 2}
.rg-row{box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;gap:6px;min-width:0}
.rg-row>label,.rg-row>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mu)}
.rg-widget{display:flex;align-items:center;gap:8px;min-width:0}
.rg-disabled{opacity:.4;pointer-events:none}
input,select,textarea,button{box-sizing:border-box;font:inherit;color:inherit;margin:0;min-width:0}
input[type=text],input[type=search],textarea,select{width:100%;height:32px;background:var(--f);border:1px solid transparent;border-radius:8px;padding:0 10px}
:is(input[type=text],input[type=search],textarea,select):focus{outline:0;border-color:var(--a)}
input[type=range]{border-radius:5px}
input[type=range]::-webkit-slider-thumb{appearance:none;width:14px;height:14px;margin-top:-5px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0008}
input[type=range]::-moz-range-thumb{width:14px;height:14px;border:0;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0008}
canvas{border-radius:8px}
.rg-search{position:relative;display:flex;padding:0 16px 14px}
.rg-search input{padding-left:32px}
.rg-search::before,.rg-search::after{content:"";position:absolute;border:solid var(--mu);pointer-events:none}
.rg-search::before{left:28px;top:10px;width:7px;height:7px;border-width:1.5px;border-radius:50%}
.rg-search::after{left:37px;top:20px;width:4px;border-width:1.5px 0 0;rotate:45deg}
.rg-empty{padding:0 16px 16px;color:var(--mu)}
`;
