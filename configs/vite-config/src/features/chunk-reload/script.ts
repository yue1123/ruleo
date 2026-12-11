/**
 * 注入到 index.html 的内联脚本。做法来自 Vite 官方文档「Load Error Handling」：
 * https://cn.vite.dev/guide/build#load-error-handling
 *
 * 动态 import（及其预加载的依赖）失败时，Vite 在 window 上派发 `vite:preloadError`。脚本的判断：
 * - 本页面已经在自动刷新了（一个 chunk 的 JS、CSS 同时 404 会连续派发几次）→ 同样 `preventDefault()`，不重复刷新
 * - 本页面是上一次自动刷新打开的，并且还没加载完、或加载完不到 10 秒 → 不处理，错误照常抛出。
 *   按「本页面加载完之后」计时，而不是按上次刷新的时间：网络再慢，刷新出来的页面加载中又失败也不会循环刷新
 * - 其他情况 → 在 sessionStorage 留下标记、`preventDefault()`、刷新页面，拿到新的 index.html。
 *   新页面一开始就读出并删掉标记，所以标记只作用于紧接着的那一次页面加载
 * - sessionStorage 读写抛错（隐私模式、被禁用）→ 留不下标记就不刷新，宁可报错也不能无限刷新
 *
 * `preventDefault()` 后 Vite 让这次动态 import 以 `undefined` 完成，等它的代码会在刷新前报出另一个错误
 * （如 React.lazy、路由解析组件失败），错误上报会收到；这是 Vite 的行为，脚本改变不了。
 *
 * 写成 ES5：开启 legacy 的项目在旧浏览器里也会执行到它，plugin-legacy 产出的 SystemJS 版本同样派发这个事件。
 */

/** sessionStorage 的 key，带本包前缀避免和项目自己的 key 冲突 */
export const CHUNK_RELOAD_KEY = 'repo-vite-config:chunk-reload'

/** 自动刷新打开的页面，加载完之后这么多毫秒内再失败就不再刷新 */
export const RELOAD_INTERVAL = 10_000

export const CHUNK_RELOAD_SCRIPT = [
  '(function(){',
  // r：本页面已经在刷新；l：本页面 load 的时间；p：本页面是上一次自动刷新打开的
  `var k=${JSON.stringify(CHUNK_RELOAD_KEY)},r=0,l=0,p=0;`,
  'try{p=sessionStorage.getItem(k)==="1";if(p)sessionStorage.removeItem(k)}catch(x){}',
  "window.addEventListener('load',function(){l=Date.now()});",
  "window.addEventListener('vite:preloadError',function(e){",
  'if(r){e.preventDefault();return}',
  `if(p&&(!l||Date.now()-l<${String(RELOAD_INTERVAL)}))return;`,
  'try{sessionStorage.setItem(k,"1")}catch(x){return}',
  'r=1;',
  'e.preventDefault();',
  'location.reload()',
  '})',
  '})()',
].join('')
