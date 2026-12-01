/* 1.14.42 验收：标点挤压 / 孤行控制 / 页码与剩余时间 / 自定义字体 / 朗读清理 / 读完本章停
   跑法：node _check_11442.js   （退出码 0 = 全过） */
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const HERE = __dirname;
const OUT = path.join(HERE, '_shots11442');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const FONT = 'C:\\Windows\\Fonts\\georgia.ttf';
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
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'chk11442-'));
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
  const size = async (w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); await sleep(400); };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
    P('  shot', name);
  };
  await send('Runtime.enable'); await send('Page.enable');
  await size(1100, 1180);
  await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/MoYinReader.html' });
  for (let i = 0; i < 100; i++) { if (await ev("document.documentElement.getAttribute('data-ready')") === '1') break; await sleep(150); }
  await sleep(500);

  P('— 载入 —');
  ok('启动无脚本异常', ERRS.length === 0, ERRS.slice(0, 2));

  // 造一本 6000 多字的书：分页要多页，才好判孤行与页码
  await ev(`(async()=>{
    let t='第一章 雨夜来客\\n\\n';
    const sent='他抬头看了看窗外，雨点打在瓦上，声音细密而绵长，像是楼上有人在慢慢走动。';
    for(let i=0;i<90;i++){
      const k=2+(i%5);                       // 每段 2~6 句，才会出现「跨页被切成 1 行」的情况
      let p='　　';
      for(let j=0;j<k;j++) p+=sent;
      if(i%5===0) p+='“谁在楼上？”他低声问了一句，没有人回答。';
      t+=p+'\\n\\n';
    }
    t+='第二章 灯下人\\n\\n　　灯芯挑高了一点，屋里亮起来。\\n\\n';
    const u=new TextEncoder().encode(t);
    const bid=await MY.importBuffer(u.buffer,'测试书.txt','txt');
    await MY.openBook(bid);
    MY.CFG.mode='page'; MY.CFG.lay='one'; MY.CFG.pageAnim='none'; MY.saveCfg(); MY.applyCfg();
    return 1;})()`);
  await sleep(1400);
  await ev("(function(){MY.renderChapter(0);return 1;})()");
  await sleep(900);

  P('— 标点挤压 —');
  const trim = await ev(`(function(){var cs=getComputedStyle(document.getElementById('page'));
    return JSON.stringify({attr:document.documentElement.getAttribute('data-punctrim'),
      trim:cs.textSpacingTrim||cs.getPropertyValue('text-spacing-trim'),
      auto:cs.textAutospace||cs.getPropertyValue('text-autospace'),
      lb:cs.lineBreak});})()`);
  P('    computed', trim);
  const tr = JSON.parse(trim);
  ok('data-punctrim = 1', tr.attr === '1');
  ok('浏览器认 text-spacing-trim', !!tr.trim && tr.trim !== 'normal' && tr.trim !== 'auto', tr.trim);
  ok('line-break = strict', tr.lb === 'strict', tr.lb);

  P('— 分页 / 页脚 —');
  const pg = await ev(`(function(){var f=document.getElementById('pgFoot');
    return JSON.stringify({count:MY.PG.count,i:MY.PG.i,foot:f.textContent,
      disp:getComputedStyle(f).display, keep:document.querySelectorAll('#page .rd-keep').length,
      cols:MY.PG.cols});})()`);
  P('    state', pg);
  const pj = JSON.parse(pg);
  ok('分页出多页', pj.count > 2, pj.count);
  ok('页脚显示', pj.disp !== 'none' && /第\s*\d+\s*\/\s*\d+\s*页/.test(pj.foot), pj.foot);
  ok('页脚带「还剩 N 分钟」', /本章还剩\s*\d+\s*分钟/.test(pj.foot), pj.foot);
  await shot('01_page_foot');
  const meta = await ev("document.getElementById('chMeta').textContent");
  ok('章首显示字数与时长', /本章 [\d,]+ 字/.test(meta) && /约 \d+ 分钟/.test(meta), meta);
  const metaOff = await ev("(function(){MY.CFG.chMeta=0;MY.saveCfg();MY.applyCfg();var d=getComputedStyle(document.getElementById('chMeta')).display;MY.CFG.chMeta=1;MY.saveCfg();MY.applyCfg();return d;})()");
  ok('关掉后章首信息隐藏', metaOff === 'none', metaOff);

  // 翻到第 3 页，页脚要跟着变
  await ev("(function(){MY.renderChapter(0);return 1;})()"); await sleep(600);
  await ev("(function(){var e=new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true});document.dispatchEvent(e);document.dispatchEvent(e);return 1;})()");
  await sleep(700);
  const pg2 = await ev("JSON.stringify({i:MY.PG.i,foot:document.getElementById('pgFoot').textContent})");
  P('    after 2 turns', pg2);
  const pj2 = JSON.parse(pg2);
  ok('翻页后页码跟着走', pj2.i >= 1 && new RegExp('第\\s*' + (pj2.i + 1) + '\\s*/').test(pj2.foot), pj2.foot);

  P('— 孤行控制 —');
  /* 大页面上段落多为 5/2 行切开，本来就不算孤行；把页面压小、字号调大，
     让「只带一行过栏」必然出现，才验得出判定真的在起作用。 */
  await size(1000, 330);
  await ev("(function(){MY.CFG.fs=26;MY.CFG.padw=20;MY.CFG.avoidWidow=1;MY.saveCfg();MY.PG.ready=0;MY.applyCfg();return 1;})()");
  await sleep(1300);
  const wid = await ev(`(function(){var el=document.getElementById('page');
    var fix=MY.pgFixOrphans();
    var end=document.getElementById('chEnd');
    var base=el.getBoundingClientRect().left+(MY.PG.padL||0);
    var col=end?Math.round((end.getBoundingClientRect().left-base)/(MY.PG.cw+MY.PG.gap)):0;
    var lastPage=Math.floor(Math.max(0,col)/(MY.PG.cols||1));
    return JSON.stringify({fix:fix,keep:document.querySelectorAll('#page .rd-keep').length,
      count:MY.PG.count, endPage:lastPage, cols:MY.PG.cols, cw:Math.round(MY.PG.cw), fs:MY.CFG.fs});})()`);
  P('    small page', wid);
  const wj = JSON.parse(wid);
  ok('孤行判定命中（rd-keep > 0）', wj.keep > 0, wj.keep);
  ok('末页能翻到「本章完」', wj.endPage === wj.count - 1, wj.endPage + '/' + wj.count);
  await shot('02_widow_on');
  const keepOff = await ev("(function(){MY.CFG.avoidWidow=0;MY.saveCfg();MY.PG.ready=0;MY.applyCfg();return document.querySelectorAll('#page .rd-keep').length;})()");
  await sleep(1000);
  ok('关掉后 rd-keep 归零', Number(keepOff) === 0, keepOff);
  await ev("(function(){MY.CFG.avoidWidow=1;MY.CFG.fs=19;MY.CFG.padw=32;MY.saveCfg();MY.PG.ready=0;MY.applyCfg();return 1;})()");
  await size(1100, 1180);
  await sleep(900);

  P('— 朗读文本清理 —');
  const tidy = await ev(`JSON.stringify([
    MY.tidySay('他说**「走吧」**……'),
    MY.tidySay('“真的吗？？？”'),
    MY.tidySay('● 第一行'),
    MY.tidySay('正常的一句话，不该被改动。')])`);
  P('    tidy', tidy);
  const tj = JSON.parse(tidy);
  ok('去掉 * 与省略号', !/[*…]/.test(tj[0]) && tj[0].indexOf('「走吧」') >= 0, tj[0]);
  ok('重复问号收成一个', tj[1] === '“真的吗？”', tj[1]);
  ok('去掉 ● 装饰符', !/●/.test(tj[2]) && tj[2].indexOf('第一行') >= 0, tj[2]);
  ok('正常句子不动', tj[3] === '正常的一句话，不该被改动。', tj[3]);

  P('— 读完本章停 —');
  const tmr = await ev(`(function(){var s=document.getElementById('spTimer');
    s.value='-1'; s.dispatchEvent(new Event('change'));
    return JSON.stringify({has:!!s.querySelector('option[value="-1"]'),left:document.getElementById('spLeft').textContent,
      stop:MY.SPK.stopChEnd});})()`);
  P('    timer', tmr);
  const tm = JSON.parse(tmr);
  ok('下拉里有「读完本章停」', tm.has);
  ok('选中后提示与状态都对', /读完本章停/.test(tm.left) && tm.stop === 1, tm);
  await ev("(function(){var s=document.getElementById('spTimer');s.value='0';s.dispatchEvent(new Event('change'));return 1;})()");

  P('— 导入字体 —');
  const fb64 = fs.readFileSync(FONT).toString('base64');
  const fname = path.basename(FONT);
  const fres = await ev(`(async()=>{
    const bin=atob(${JSON.stringify(fb64)}); const u=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    const dt=new DataTransfer(); dt.items.add(new File([u], ${JSON.stringify(fname)}, {type:'font/ttf'}));
    const inp=document.getElementById('fontFile'); inp.files=dt.files;
    inp.dispatchEvent(new Event('change'));
    await new Promise(r=>setTimeout(r,1600));
    return JSON.stringify({n:(MY.CFG.myFonts||[]).length, ff:MY.CFG.ff,
      fam:getComputedStyle(document.getElementById('page')).fontFamily.slice(0,60),
      faces:[...document.fonts].filter(f=>/^MYF-/.test(f.family)).length});})()`);
  P('    font', fres);
  const fj = JSON.parse(fres);
  ok('字体已登记', fj.n === 1 && /^my:/.test(fj.ff), fj.ff);
  ok('正文已用上导入的字体', /MYF-/.test(fj.fam), fj.fam);
  ok('FontFace 已注册进文档', fj.faces >= 1, fj.faces);
  await shot('03_my_font');

  // 面板里能看到「我的字体」和「导入」按钮 + 三个细节开关
  await ev("document.getElementById('btnType').click()"); await sleep(700);
  const panel = await ev(`(function(){var b=document.getElementById('modalBody');
    return JSON.stringify({my:b.querySelector('.ffGrid button.myf')?1:0,
      add:b.querySelector('[data-act="fontAdd"]')?1:0,
      det:(b.textContent.match(/标点挤压|孤行控制|页码/g)||[]).length,
      del:b.querySelector('[data-fontdel]')?1:0});})()`);
  P('    panel', panel);
  const pn = JSON.parse(panel);
  ok('排版面板有「我的字体」按钮', pn.my === 1);
  ok('排版面板有「导入字体」', pn.add === 1);
  ok('排版面板有「细节」三项', pn.det >= 3, pn.det);
  ok('自定义字体带 × 卸载', pn.del === 1);
  await shot('04_type_panel');
  await ev("document.getElementById('modalX').click()"); await sleep(300);

  // 卸载：点面板里那个 ×，字体与配置都该回落到宋体
  await ev("document.getElementById('btnType').click()"); await sleep(600);
  await ev("(function(){var x=document.querySelector('.ffGrid button.myf i');if(x)x.click();return 1;})()");
  await sleep(700);
  const after = await ev("JSON.stringify({n:(MY.CFG.myFonts||[]).length,ff:MY.CFG.ff,fam:getComputedStyle(document.getElementById('page')).fontFamily.slice(0,24)})");
  P('    after del', after);
  const aj = JSON.parse(after);
  ok('卸载后字体登记清空、回到宋体', aj.n === 0 && aj.ff === 'serif' && !/^MYF-/.test(aj.fam), aj);
  await ev("document.getElementById('modalX').click()"); await sleep(300);

  // 手机窄屏：页脚不能被裁掉，也不能压住最后一行
  await size(390, 800);
  await ev("(function(){MY.CFG.lay='auto';MY.CFG.mode='page';MY.CFG.fs=19;MY.saveCfg();MY.PG.ready=0;MY.applyCfg();return 1;})()");
  await sleep(900);
  const narrow = await ev(`(function(){var f=document.getElementById('pgFoot'),r=f.getBoundingClientRect(),
    w=document.getElementById('pageWrap').getBoundingClientRect(),p=document.getElementById('page');
    return JSON.stringify({foot:f.textContent,r:Math.round(r.right),wrap:Math.round(w.right),
      vis:getComputedStyle(f).display,padB:getComputedStyle(p).paddingBottom,count:MY.PG.count});})()`);
  P('    narrow', narrow);
  const nr = JSON.parse(narrow);
  ok('窄屏页脚在容器内', nr.r <= nr.wrap + 1, nr);
  await shot('05_narrow');

  ok('全程无脚本异常', ERRS.length === 0, ERRS.slice(0, 3));
  server.close(); try { edge.kill(); } catch (e) { }
  P('\n' + (FAIL ? '✗ ' + FAIL + ' 项未通过' : '✓ 全部通过'));
  process.exit(FAIL ? 1 : 0);
})().catch(e => { P('崩了：' + e.stack); process.exit(2); });
