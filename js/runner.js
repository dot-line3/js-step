/* 코드 실행기: 사용자 코드를 Web Worker 안에서 실행한다.
 * - Worker는 페이지(DOM, localStorage)에 접근할 수 없다.
 * - 제한 시간을 넘기면 worker.terminate()로 강제 종료한다(무한 루프 대응).
 * - console.log / alert / prompt / confirm 출력은 수집해서 돌려준다.
 */
(function () {
  const WORKER_SRC = `
  const logs = [];
  let pending = 0;
  const fmt = (v, depth) => {
    depth = depth || 0;
    if (typeof v === 'string') return depth ? JSON.stringify(v) : v;
    if (typeof v === 'bigint') return v + 'n';
    if (typeof v === 'symbol') return v.toString();
    if (typeof v === 'function') return v.toString().startsWith('class') ? '[class ' + (v.name || 'anonymous') + ']' : '[Function: ' + (v.name || 'anonymous') + ']';
    if (v === null || typeof v !== 'object') return String(v);
    if (v instanceof Error) return v.name + ': ' + v.message;
    if (depth > 2) return Array.isArray(v) ? '[Array]' : '[Object]';
    if (Array.isArray(v)) return '[' + v.map(x => fmt(x, depth + 1)).join(', ') + ']';
    if (v instanceof Map) return 'Map(' + v.size + ') {' + [...v].map(([k, x]) => fmt(k, depth + 1) + ' => ' + fmt(x, depth + 1)).join(', ') + '}';
    if (v instanceof Set) return 'Set(' + v.size + ') {' + [...v].map(x => fmt(x, depth + 1)).join(', ') + '}';
    if (v instanceof Date) return isNaN(v) ? 'Invalid Date' : v.toISOString();
    if (v instanceof Promise) return 'Promise {...}';
    const name = v.constructor && v.constructor !== Object && v.constructor.name ? v.constructor.name + ' ' : '';
    const keys = Object.keys(v);
    if (!keys.length) return name + '{}';
    return name + '{ ' + keys.map(k => k + ': ' + fmt(v[k], depth + 1)).join(', ') + ' }';
  };
  const push = (kind, args) => { logs.push({ kind, text: args.map(a => fmt(a)).join(' ') }); postMessage({ type: 'log', entry: logs[logs.length - 1] }); };
  self.console = {
    log: (...a) => push('log', a), info: (...a) => push('log', a), debug: (...a) => push('log', a),
    warn: (...a) => push('warn', a), error: (...a) => push('error', a),
    table: (...a) => push('log', a), dir: (...a) => push('log', a),
  };
  self.alert = (m) => { push('alert', ['[alert] ' + (m === undefined ? '' : fmt(m))]); };
  let promptAnswers = [];
  self.prompt = (m, d) => { const ans = promptAnswers.length ? promptAnswers.shift() : (d === undefined ? null : String(d)); push('alert', ['[prompt] ' + (m || '') + ' → ' + (ans === null ? 'null(취소)' : JSON.stringify(ans))]); return ans; };
  self.confirm = (m) => { push('alert', ['[confirm] ' + (m || '') + ' → true']); return true; };
  const _st = setTimeout, _ct = clearTimeout, _si = setInterval, _ci = clearInterval;
  const timers = new Set();
  self.setTimeout = (fn, ms, ...args) => { pending++; const id = _st(() => { timers.delete(id); pending--; try { typeof fn === 'function' ? fn(...args) : 0; } catch (e) { reportErr(e); } }, ms); timers.add(id); return id; };
  self.clearTimeout = (id) => { if (timers.delete(id)) pending--; _ct(id); };
  const intervals = new Set();
  self.setInterval = (fn, ms, ...args) => { pending++; const id = _si(() => { try { fn(...args); } catch (e) { reportErr(e); } }, ms); intervals.add(id); return id; };
  self.clearInterval = (id) => { if (intervals.delete(id)) pending--; _ci(id); };
  const reportErr = (e) => { const t = (e && e.name ? e.name + ': ' + e.message : 'Uncaught ' + fmt(e, 1)); logs.push({ kind: 'error', text: t }); postMessage({ type: 'log', entry: { kind: 'error', text: t } }); };
  self.addEventListener('unhandledrejection', (ev) => { ev.preventDefault(); const e = ev.reason; reportErr({ name: 'Uncaught (in promise) ' + (e && e.name ? e.name : ''), message: e && e.message !== undefined ? e.message : fmt(e, 1) }); });

  const deepEqual = (a, b) => {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (a instanceof Map || a instanceof Set) return fmt(a) === fmt(b);
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every(k => deepEqual(a[k], b[k]));
  };

  const waitIdle = async (maxMs) => {
    const start = Date.now();
    // 마이크로태스크와 대기 중인 타이머가 모두 끝날 때까지 기다린다.
    while (Date.now() - start < maxMs) {
      await new Promise(r => _st(r, 0));
      await new Promise(r => _st(r, 0));
      if (pending === 0 || (pending === intervals.size && intervals.size > 0 && Date.now() - start > 1500)) break;
      await new Promise(r => _st(r, 20));
    }
  };

  onmessage = async (ev) => {
    const { code, tests, prompts, idleMs } = ev.data;
    promptAnswers = (prompts || []).slice();
    let error = null;
    let fnBody = '"use strict";\\n' + code;
    if (ev.data.sloppy) fnBody = code;
    let testResults = null;
    try {
      // 테스트 표현식이 사용자 코드의 함수/변수를 참조할 수 있도록 같은 스코프에서 평가한다.
      const testSrc = (tests || []).map((t, i) => 'try { __r[' + i + '] = { ok: true, value: (' + t.expr + ') }; } catch (e) { __r[' + i + '] = { ok: false, error: (e && e.name ? e.name + ": " + e.message : String(e)) }; }').join('\\n');
      const wrapped = fnBody + '\\n;' + (tests && tests.length ? 'return (async () => { const __r = []; ' + testSrc + '\\n for (let i = 0; i < __r.length; i++) { if (__r[i].ok && __r[i].value && typeof __r[i].value.then === "function") { try { __r[i].value = await __r[i].value; } catch (e) { __r[i] = { ok: false, error: (e && e.name ? e.name + ": " + e.message : String(e)) }; } } } return __r; })();' : '');
      const fn = new Function(wrapped);
      const r = fn();
      if (tests && tests.length) {
        const raw = await r;
        testResults = tests.map((t, i) => {
          const x = raw[i];
          if (!x.ok) return { expr: t.expr, pass: false, got: x.error, expected: fmt(t.expected, 1) };
          const pass = deepEqual(x.value, t.expected);
          return { expr: t.expr, pass, got: fmt(x.value, 1), expected: fmt(t.expected, 1) };
        });
      }
    } catch (e) {
      error = (e && e.name ? e.name + ': ' + e.message : 'Uncaught ' + fmt(e, 1));
      logs.push({ kind: 'error', text: error });
      postMessage({ type: 'log', entry: { kind: 'error', text: error } });
    }
    await waitIdle(idleMs || 2500);
    postMessage({ type: 'done', logs, error, testResults });
  };
  `;

  let workerUrl = null;
  function getWorkerUrl() {
    if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    return workerUrl;
  }

  /**
   * run(code, opts) -> Promise<{logs, error, testResults, timedOut}>
   * opts: { tests:[{expr, expected}], prompts:[...], timeout(ms), onLog(entry), sloppy }
   */
  function run(code, opts) {
    opts = opts || {};
    const timeout = opts.timeout || 4000;
    return new Promise((resolve) => {
      let worker;
      try {
        worker = new Worker(getWorkerUrl());
      } catch (e) {
        resolve({ logs: [{ kind: 'error', text: '이 브라우저에서는 코드 실행기를 시작할 수 없습니다: ' + e.message }], error: e.message, testResults: null, timedOut: false });
        return;
      }
      const live = [];
      const timer = setTimeout(() => {
        worker.terminate();
        live.push({ kind: 'error', text: '⏱ 실행 시간이 ' + (timeout / 1000) + '초를 넘어 중단했습니다. 무한 루프가 없는지 확인해 보세요.' });
        resolve({ logs: live, error: 'timeout', testResults: null, timedOut: true });
      }, timeout);
      worker.onmessage = (ev) => {
        if (ev.data.type === 'log') { live.push(ev.data.entry); opts.onLog && opts.onLog(ev.data.entry); }
        if (ev.data.type === 'done') {
          clearTimeout(timer);
          worker.terminate();
          resolve({ logs: ev.data.logs, error: ev.data.error, testResults: ev.data.testResults, timedOut: false });
        }
      };
      worker.onerror = (ev) => {
        ev.preventDefault();
        clearTimeout(timer);
        worker.terminate();
        const text = 'SyntaxError: ' + (ev.message || '문법 오류').replace(/^Uncaught\s+/, '').replace(/^SyntaxError:\s*/, '');
        resolve({ logs: live.concat([{ kind: 'error', text }]), error: text, testResults: null, timedOut: false });
      };
      worker.postMessage({ code, tests: opts.tests || null, prompts: opts.prompts || null, sloppy: !!opts.sloppy, idleMs: Math.max(500, timeout - 800) });
    });
  }

  const outputText = (res) => res.logs.filter(l => l.kind !== 'warn').map(l => l.text).join('\n').trim();

  window.Runner = { run, outputText };
})();
