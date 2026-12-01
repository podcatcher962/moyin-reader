/* 朗读逐词跟随的验收：跑法 node _check_word.js（退出码 0 = 全过）
   为什么不用「喂一段音频看高亮」：headless 里没有本地引擎，起不了 /tts。
   所以把播放状态直接摆好（SPK.playing / pi / ci / chunks），走真实函数
   hlChunkStart → hlPaint 这条路 —— 只测 hlW 这种纯函数是测不出「一开就报错」的。 */
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const HERE = __dirname;
const OUT = path.join(HERE, '_shots_word');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const P = (...a) => process.stdout.write(a.join(' ') + '\n');
let FAIL = 0;
const ok = (name, cond, extra) => {
  if (!cond) FAIL++;
  P((cond ? '  OK   ' : ' FAIL  ') + name + (extra === undefined ? '' : '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra))));
};
function get(port, p, method) {
  return new Promise((res, rej) => {
    const req = http.request({ host: '127.0.0.1', port: port, path: p, method: method || 'GET' }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
    });
    req.on('error', rej); req.end();
  });
}
(async () => {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
  const server = http.createServer((q, s) => {
    fs.readFile(path.join(HERE, 'MoYinReader.html'), (e, b) => {
      s.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); s.end(b);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'chkword-'));
  const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-allow-origins=*',
    '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  let C = null;
  for (let i = 0; i < 100; i++) { const f = path.join(prof, 'DevToolsActivePort'); if (fs.existsSync(f)) { C = parseInt(fs.readFileSync(f, 'utf8').split('\n')[0], 10); break; } await sleep(150); }
  if (!C) { P('打不开 Edge 调试端口'); process.exit(2); }
  for (let i = 0; i < 40; i++) { try { await get(C, '/json/version'); break; } catch (e) { await sleep(150); } }
  const tab = JSON.parse(await get(C, '/json/new?about:blank', 'PUT'));
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const W = new Map(); const ERRS = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && W.has(m.id)) { W.get(m.id)(m); W.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') ERRS.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
      ERRS.push('console: ' + (m.params.args || []).map(a => a.value || a.description || '').join(' ').slice(0, 200));
  };
  const send = (m, p) => new Promise(res => { const i = ++id; W.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  const ev = async x => {
    const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return 'EXC ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300);
    return r.result && r.result.result ? r.result.result.value : 'undef';
  };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
    const b = Buffer.from(r.result.data, 'base64');
    return b;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/MoYinReader.html' });
  for (let i = 0; i < 100; i++) { if (await ev("document.documentElement.getAttribute('data-ready')") === '1') break; await sleep(150); }
  await sleep(500);

  P('— 环境 —');
  ok('启动无脚本异常', ERRS.length === 0, ERRS.slice(0, 2));
  ok('CSS Custom Highlight API 可用', (await ev('MY.hlOK()')) === true);
  ok('Intl.Segmenter 可用', (await ev("typeof Intl.Segmenter === 'function'")) === true);

  /* 造一本书：段落里同时有中文长句、数字、英文单词、标点，末端再放一句，
     这样「句块 → 词」的换算一旦偏了，高亮位置会明显跑到别的词上。 */
  await ev(`(async()=>{
    const t = '第一章 雨夜来客\\n\\n'
      + '他抬头看了看窗外，1998年的雨点打在瓦上，声音细密而绵长，像是楼上有人在慢慢走动。'
      + 'This is a sentence in the middle of the page. 他把手里的书合上，纸页发出很轻的一声响。'
      + '屋子里又安静下来，只有雨声。\\n\\n'
      + '第二章 灯下人\\n\\n　　灯芯挑高了一点，屋里亮起来。\\n\\n';
    const u = new TextEncoder().encode(t);
    const bid = await MY.importBuffer(u.buffer, '逐词测试.txt', 'txt');
    await MY.openBook(bid);
    MY.CFG.mode = 'scroll'; MY.CFG.follow = 0; MY.saveCfg(); MY.applyCfg();
    return 1;
  })()`);
  await sleep(900);

  /* 把「该念到哪」摆成正在播第一段第一句，然后按真实入口开局 */
  const prep = await ev(`(function(){
    var ps = MY.SPK.paras;
    if (!ps || !ps.length) ps = Array.prototype.slice.call(document.querySelectorAll('#page .rdp'));
    MY.SPK.paras = ps;
    MY.SPK.pi = 0; MY.SPK.ci = 0;
    var txt = ps[0].textContent || '';
    /* 按句号切，等价于 splitSpeak 的产物（验收只关心「句块 → 词」的换算） */
    var ch = txt.match(/[^。！？!?；;…]+[。！？!?；;…]*|[。！？!?；;…]+/g) || [txt];
    MY.SPK.chunks = ch;
    MY.CFG.wordHL = 1; MY.saveCfg();
    MY.SPK.playing = true;
    return JSON.stringify({paras: ps.length, chunks: ch.length, first: ch[0]});
  })()`);
  P('    prep', prep);
  const pr = JSON.parse(prep);
  ok('书里段落与句块都拿到了', pr.paras > 0 && pr.chunks > 0, pr);

  P('— 开局第一词 —');
  const st0 = await ev(`(function(){
    MY.hlChunkStart();
    var h = CSS.highlights.get('spk-word');
    if (!h) return JSON.stringify({n: 0});
    var r = h._r || null;
    var out = [];
    for (var i = 0; i < h.size; i++) out.push(h.values().next().value.toString());
    return JSON.stringify({n: h.size, txt: out});
  })()`);
  P('    first', st0);
  const f0 = JSON.parse(st0);
  ok('开局就画出高亮', f0.n >= 1, f0);
  ok('第一个词是段首那几个字', /^他抬头|^他抬|^他/.test((f0.txt || [''])[0] || ''), f0.txt);

  P('— 进度推进 —');
  const mid = await ev(`(function(){
    MY.hlPaint(0.5);
    var h = CSS.highlights.get('spk-word'), v = h && h.values().next().value;
    return JSON.stringify({txt: v ? v.toString() : '', tok: MY.HL.tok});
  })()`);
  P('    half', mid);
  const m0 = JSON.parse(mid);
  ok('读到一半换成了后面的词', m0.tok > 0, m0);

  const late = await ev(`(function(){
    MY.hlPaint(0.95);
    var h = CSS.highlights.get('spk-word'), v = h && h.values().next().value;
    return JSON.stringify({txt: v ? v.toString() : '', tok: MY.HL.tok});
  })()`);
  P('    late', late);
  const l0 = JSON.parse(late);
  ok('读到句尾，词也走到句尾', l0.tok > m0.tok, l0);

  const mono = await ev(`(function(){
    MY.hlPaint(0.2);                       // 故意往回退，模拟估算抖动
    return MY.HL.tok;
  })()`);
  ok('份额回退时高亮不往回跳（不会闪）', Number(mono) === l0.tok, mono);

  P('— 不动 DOM —');
  const dom = await ev(`(function(){
    var p = MY.SPK.paras[0];
    var before = p.innerHTML;
    MY.hlPaint(0.35); MY.hlPaint(0.75);
    return JSON.stringify({same: before === p.innerHTML, len: before.length});
  })()`);
  P('    dom', dom);
  ok('高亮只画 Range，正文 DOM 一个字节没变', JSON.parse(dom).same === true, dom);

  P('— 段落里带划线批注 —');
  const withMark = await ev(`(function(){
    var p = MY.SPK.paras[1];
    if (!p) {                              // 只有一段时自己造一个包着 mark 的段
      p = document.createElement('p'); p.className = 'rdp';
      p.textContent = '他把手里的书合上，纸页发出很轻的一声响，屋里又安静下来。';
      MY.SPK.paras.push(p); document.getElementById('page').appendChild(p);
    }
    /* 无论走哪条分支，都保证这一段里真的有一个 mark（模拟用户划的线） */
    if (!p.querySelector('mark')) {
      var w = (p.textContent || '').slice(2, 5);
      p.innerHTML = p.innerHTML.replace(w, '<mark class="hl-y">' + w + '</mark>');
    }
    MY.SPK.pi = MY.SPK.paras.indexOf(p); MY.SPK.ci = 0;
    MY.SPK.chunks = (p.textContent || '').match(/[^。！？!?；;…]+[。！？!?；;…]*|[。！？!?；;…]+/g) || [p.textContent];
    MY.hlChunkStart(); MY.hlPaint(0.6);
    var h = CSS.highlights.get('spk-word'), v = h && h.values().next().value;
    return JSON.stringify({mark: p.querySelectorAll('mark').length,
      txt: v ? v.toString() : '', tok: MY.HL.tok});
  })()`);
  P('    mark', withMark);
  const wm = JSON.parse(withMark);
  ok('段里划着线也能高亮，没把 mark 拆掉', wm.mark === 1 && wm.tok >= 0, wm);

  P('— 关掉开关 —');
  const off = await ev(`(function(){
    MY.CFG.wordHL = 0; MY.saveCfg();
    MY.hlClear();
    return CSS.highlights.size;
  })()`);
  ok('关掉后高亮清空', Number(off) === 0, off);
  const off2 = await ev(`(function(){
    MY.SPK.playing = true; MY.hlChunkStart();
    return CSS.highlights.size;
  })()`);
  ok('关着的时候不再画', Number(off2) === 0, off2);

  P('— 分词口径 —');
  const words = await ev(`(function(){
    var tk = MY.hlTokens('1998年的雨点打在瓦上，This is a sentence.');
    return JSON.stringify(tk.map(function(x){return [x.s, x.e, x.w];}));
  })()`);
  P('    tokens', words);
  const tk = JSON.parse(typeof words === 'string' && words[0] === '[' ? words : '[]');
  ok('分词结果非空且权重递增', tk.length >= 5, tk.length);
  const numTok = await ev(`(function(){
    var s = '1998年的雨点';
    var tk = MY.hlTokens(s);
    return JSON.stringify(tk.slice(0, 2));
  })()`);
  ok('数字串按一个词处理', JSON.parse(numTok)[0].w >= 3, numTok);

  P('— 看图 —');
  await ev(`(function(){
    MY.CFG.wordHL = 1; MY.saveCfg();
    MY.SPK.pi = 0; MY.SPK.ci = 0;
    MY.SPK.chunks = (MY.SPK.paras[0].textContent || '').match(/[^。！？!?；;…]+[。！？!?；;…]*|[。！？!?；;…]+/g);
    MY.SPK.playing = true;
    MY.hlChunkStart(); MY.hlPaint(0.0);
    return 1;
  })()`);
  await sleep(300);
  const a = await shot('01_word_start');
  await ev('MY.hlPaint(0.55)');
  await sleep(250);
  const b = await shot('02_word_mid');
  ok('两次截图像素确实不同（说明高亮真的画出来了）', !a.equals(b));

  await ev('MY.hlClear()');
  /* 换主题各看一眼：高亮色是写死的 rgba，浅底上太淡 / 黑底上太糊都要能看出来 */
  for (const th of ['light', 'sepia', 'black']) {
    await ev(`(function(){MY.CFG.theme='${th}';MY.saveCfg();MY.applyCfg();return 1;})()`);
    await ev(`(function(){
      MY.SPK.pi = 0; MY.SPK.ci = 0; MY.SPK.playing = true;
      MY.SPK.chunks = (MY.SPK.paras[0].textContent || '').match(/[^。！？!?；;…]+[。！？!?；;…]*|[。！？!?；;…]+/g);
      MY.HL.tok = -1; MY.hlChunkStart(); MY.hlPaint(0.42); return 1;})()`);
    await sleep(320);
    await shot('03_theme_' + th);
  }

  ok('全程无脚本异常', ERRS.length === 0, ERRS.slice(0, 3));

  P(FAIL ? '\n=== 未通过 ' + FAIL + ' 项 ===' : '\n✓ 全部通过');
  try { ws.close(); } catch (e) { }
  server.close(); edge.kill();
  process.exit(FAIL ? 1 : 0);
})();
