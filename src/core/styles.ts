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
.rg-panel{all:initial;display:block;box-sizing:border-box;width:var(--vippa-width,260px);font:12px/1.4 var(--vippa-font,system-ui,sans-serif);color:var(--vippa-fg,#e6e6e6);background:var(--vippa-bg,#1e1e1e);border-radius:var(--vippa-radius,4px)}
.rg-fixed{max-height:calc(100vh - 16px);overflow:auto}
summary{cursor:pointer;padding:4px 8px;font-weight:600;user-select:none}
summary:focus-visible,input:focus-visible,select:focus-visible,button:focus-visible,textarea:focus-visible,canvas:focus-visible{outline:1px solid var(--vippa-accent,#4c9eff)}
.rg-children{padding:0 0 4px}
.rg-row{box-sizing:border-box;display:flex;align-items:center;gap:6px;min-height:var(--vippa-row-height,24px);padding:2px 8px}
.rg-row>label{flex:0 0 38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--vippa-muted,#a0a0a0)}
.rg-widget{flex:1;display:flex;align-items:center;gap:4px;min-width:0}
.rg-disabled{opacity:.5;pointer-events:none}
input,select,textarea,button{box-sizing:border-box;font:inherit;color:inherit;margin:0;min-width:0}
input[type=text],textarea,select{width:100%;background:var(--vippa-input-bg,#2c2c2c);border:1px solid var(--vippa-border,#3a3a3a);border-radius:2px;padding:2px 4px}
input[type=range]{flex:1;accent-color:var(--vippa-accent,#4c9eff)}
`;
