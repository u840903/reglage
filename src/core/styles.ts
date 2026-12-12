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
.rg-panel{all:initial;color-scheme:var(--vippa-scheme,light dark);--bg:var(--vippa-bg,light-dark(#fffd,#18181bd9));--fg:var(--vippa-fg,light-dark(#18181b,#f4f4f5));--mu:var(--vippa-muted,light-dark(#71717a,#a1a1aa));--a:var(--vippa-accent,#6d74f6);--f:var(--vippa-input-bg,light-dark(#0000000d,#ffffff12));--l:var(--vippa-border,light-dark(#00000014,#ffffff14));--h:light-dark(#0000000a,#ffffff0a);--r:var(--vippa-radius,12px);display:block;box-sizing:border-box;width:var(--vippa-width,280px);font:500 11.5px/1.35 var(--vippa-font,ui-sans-serif,system-ui,sans-serif);color:var(--fg);background:var(--bg);border:1px solid var(--l);border-radius:var(--r);box-shadow:0 12px 40px -8px #0006,0 2px 6px #0002;backdrop-filter:blur(20px) saturate(1.6);-webkit-font-smoothing:antialiased;overflow:hidden}
.rg-fixed{max-height:calc(100vh - 16px);overflow:auto;scrollbar-width:thin}
summary{display:flex;align-items:center;gap:6px;cursor:pointer;list-style:none;padding:0 10px;height:32px;user-select:none;font-weight:600}
summary::-webkit-details-marker{display:none}
summary::before{content:"";width:6px;height:6px;margin:0 3px 0 1px;border:solid var(--mu);border-width:0 1.5px 1.5px 0;rotate:-45deg;transition:rotate .15s}
details[open]>summary::before{rotate:45deg;translate:0 -2px}
.rg-panel>summary{height:38px;font-size:12px}
.rg-panel[open]>summary{border-bottom:1px solid var(--l)}
:focus-visible{outline:2px solid var(--a);outline-offset:-1px}
.rg-children{padding:4px 0}
.rg-row{box-sizing:border-box;display:flex;align-items:center;gap:8px;min-height:var(--vippa-row-height,30px);padding:2px 10px;border-radius:6px;margin:0 4px}
.rg-row:hover{background:var(--h)}
.rg-row>label,.rg-row>span{flex:0 0 36%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mu)}
.rg-widget{flex:1;display:flex;align-items:center;gap:6px;min-width:0}
.rg-disabled{opacity:.45;pointer-events:none}
input,select,textarea,button{box-sizing:border-box;font:inherit;color:inherit;margin:0;min-width:0}
input[type=text],input[type=search],textarea,select{width:100%;height:24px;background:var(--f);border:1px solid transparent;border-radius:6px;padding:0 7px;transition:border-color .15s,background .15s}
:is(input[type=text],input[type=search],textarea,select):hover{border-color:var(--l)}
:is(input[type=text],input[type=search],textarea,select):focus{outline:0;border-color:var(--a);background-color:transparent}
.rg-search{position:relative;display:flex;padding:8px 10px 4px}
.rg-search input{height:28px;padding-left:26px}
.rg-search::before,.rg-search::after{content:"";position:absolute;border:solid var(--mu);pointer-events:none}
.rg-search::before{left:19px;top:17px;width:6px;height:6px;border-width:1.5px;border-radius:50%}
.rg-search::after{left:27px;top:26px;width:3px;border-width:1.5px 0 0;rotate:45deg}
.rg-search input::-webkit-search-cancel-button{cursor:pointer}
input[type=range]{border-radius:5px}
input[type=range]::-webkit-slider-thumb{appearance:none;width:12px;height:12px;margin-top:-4px;border-radius:50%;background:#fff;box-shadow:0 0 0 .5px #0003,0 1px 3px #0005}
input[type=range]::-moz-range-thumb{width:12px;height:12px;border:0;border-radius:50%;background:#fff;box-shadow:0 0 0 .5px #0003,0 1px 3px #0005}
canvas{border-radius:6px}
.rg-empty{padding:10px 14px 12px;color:var(--mu)}
`;
