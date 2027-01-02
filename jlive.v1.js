/* jlive.v1.js — 매매일지 전용 장중 표시 모듈 (블록 JOURNAL-PRICE-REFRESH-20261202-R2 §2·§3).
   일지 페이지(trade_journal.py 가 생성)만 이 파일을 참조한다. 리포트 페이지·mtchart.v1.js 는 건드리지 않는다.
   data-cfg(JSON) = { u: 가격 파일 URL, price: 0|1, chart: 0|1, built: 이 페이지 생성 시각(ISO), lag: 지연 문턱 분(기본 25) }
   가격 파일 p.json = { v:1, asof:ISO, d:'YYYYMMDD'(세션 ET 날짜), final:bool, items:{ 티커:{ p:현재가, r:손익%, ov:'line'|'bar', o,h,l,v, [pc:직전 정규장 확정 종가, pcd:그 날짜, dc:당일 등락률%] } } }
   (pc·pcd·dc 는 스위치 #334 ON 일 때 틱이 싣는다 — 시세성 값만. 없어도 오류 0.)
   규칙
     · 파일 없음·읽기 실패·형식 불일치 = 아무것도 바꾸지 않는다(오류 표시 0 — 정기 재빌드 값 그대로).
     · p.json 의 기준 시각이 이 페이지 생성 시각보다 오래되면 덮어쓰지 않는다(정기 재빌드가 더 새 값).
     · [JOURNAL-CARD-PRICELINE-FIX-20261202] 정규장 밖(마감 확정 p.json)에는 「가격 기준」 자리에 「MM.DD 종가 기준」을 쓴다(p.d = 세션 날짜). 빌드 때 종가 기준으로 그려진 카드는 data-jp-cl 표시.
     · price: 목록 카드 .prl[data-jp-tk] 의 현재가·손익 % 와 종목 페이지 [data-jp-px]·[data-jp-ret] 를 덮어쓰고 「가격 기준 HH:MM」 표기.
       [JOURNAL-CARD-PRICELINE-20261202] 신 형식 카드(`.prl.pl2`: 1행 .p1 = 현재가 .px + 당일 등락률 괄호 .dc / 2행 .p2 = 「진입가 대비」 값)는 p.json 항목의 dc(당일 등락률 %)로
       현재가·괄호의 색(up/dn/fl)·화살표·값을 같은 규칙으로 덮어쓴다 — dc 가 없으면(직전 종가 없음·구 형식 파일) 괄호를 지우고 현재가는 중립 색. 구 형식 카드(`.prl` 만)는 종전 그대로.
       기준 시각이 lag 분 넘게 낡으면 「(지연)」, 마감 확정 값이면 「(마감)」.
     · chart: 일지 종목 페이지의 mtchart 위에 「장중(미확정)」 덧그림 — 시가·고가·저가가 있으면 미확정 봉 1개, 없으면 현재가 가로선 1개.
       확정 봉(같은 날짜)이 이미 있으면 그리지 않는다(중복 0). 확정 봉 저장소·mt-charts 에는 아무것도 쓰지 않는다. */
(function () {
  'use strict';
  if (window.__JLIVE) return;
  window.__JLIVE = 1;
  var S = document.currentScript, CFG = {};
  try { CFG = JSON.parse((S && S.getAttribute('data-cfg')) || '{}') || {}; } catch (e) { CFG = {}; }
  if (!CFG.u) return;
  var LAG_MS = (CFG.lag || 25) * 60000, BUILT = Date.parse(CFG.built || ''), REFRESH_MS = 300000, last = null, timer = null;

  function hhmm(ms) {
    try { return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' }).format(new Date(ms)); }
    catch (e) { var d = new Date(ms + 9 * 3600000); return ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2); }
  }
  function fmtPx(v) { return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtRet(r) { return (r >= 0 ? '+' : '') + r.toFixed(2) + '%'; }
  function ok(p) {
    return p && typeof p === 'object' && p.v === 1 && p.items && typeof p.items === 'object' && isFinite(Date.parse(p.asof));
  }
  function fresh(p) { return !isFinite(BUILT) || Date.parse(p.asof) > BUILT; }          // 페이지 값보다 새 것만

  function stamp(p, n) {
    var els = document.querySelectorAll('[data-jp-asof]');
    if (!els.length) return;
    var a = Date.parse(p.asof), late = (Date.now() - a) > LAG_MS && !p.final;
    var t = '가격 기준 ' + hhmm(a) + (p.final ? ' (마감)' : (late ? ' (지연)' : ''));
    // [JOURNAL-CARD-PRICELINE-FIX-20261202] 신 형식 카드 페이지에서 마감 확정 값이면 「MM.DD 종가 기준」(정규장 밖 = 마지막 정규장 종가 기준)
    var m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(p.d || ''));
    if (p.final && m && document.querySelector('.prl.pl2')) t = m[2] + '.' + m[3] + ' 종가 기준';
    for (var i = 0; i < els.length; i++) {
      els[i].textContent = t; els[i].hidden = false; els[i].setAttribute('title', '장중 가격 — 메리츠 보유 시세(10분 간격)에서 가져온 값입니다. 정기 재빌드 때 일지 기준 값으로 돌아옵니다.');
    }
  }
  function setRet(el, r) {
    el.textContent = fmtRet(r);
    if (el.classList.contains('pos') || el.classList.contains('neg')) { el.classList.remove('pos', 'neg'); el.classList.add(r >= 0 ? 'pos' : 'neg'); }
  }
  // ── [JOURNAL-CARD-PRICELINE-20261202] 신 형식 카드 덮어쓰기 ──
  var ARROW = { up: '\u2191', dn: '\u2193', fl: '\u2192' };
  function dcCls(dc) { var r = Math.round(dc * 100) / 100; return r > 0 ? 'up' : (r < 0 ? 'dn' : 'fl'); }
  function dcText(dc) { var c = dcCls(dc); return '(' + ARROW[c] + (c === 'fl' ? '0.00%' : fmtRet(Math.round(dc * 100) / 100)) + ')'; }
  function setPct(el, r) { el.textContent = fmtRet(r); el.classList.remove('pos', 'neg', 'dim'); el.classList.add(r >= 0 ? 'pos' : 'neg'); }
  function applyPl2(el, it) {
    var px = el.querySelector('.p1 .px'), p1 = el.querySelector('.p1');
    if (!px || !p1) return;
    px.textContent = fmtPx(it.p);
    var dc = el.querySelector('.p1 .dc'), has = (typeof it.dc === 'number' && isFinite(it.dc)), cls = has ? dcCls(it.dc) : 'fl';
    if (has) {
      if (!dc) { dc = document.createElement('span'); p1.appendChild(dc); }
      dc.className = 'dc ' + cls; dc.textContent = dcText(it.dc);
      dc.setAttribute('title', '당일 등락률 = 현재가 \u00F7 직전 정규장' + (it.pcd ? '(' + String(it.pcd).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') + ')' : '') + ' 확정 종가' + (it.pc > 0 ? ' ' + it.pc : '') + ' \u2212 1 (장중 갱신 값)');
    } else if (dc) { dc.parentNode.removeChild(dc); }
    px.className = 'px ' + cls;
    if (typeof it.r === 'number' && isFinite(it.r)) {
      var v = el.querySelector('.p2 > span:not(.lb)'); if (v) setPct(v, it.r);
      var card = el.closest ? el.closest('.tr') : null; if (card) card.setAttribute('data-ret', String(it.r));
    }
  }
  function applyPrice(p) {
    var n = 0, i, it, tk;
    var prl = document.querySelectorAll('.prl[data-jp-tk]');
    for (i = 0; i < prl.length; i++) {
      tk = prl[i].getAttribute('data-jp-tk'); it = p.items[tk];
      if (!it || !(it.p > 0)) continue;
      if (prl[i].classList.contains('pl2')) { applyPl2(prl[i], it); n++; continue; }
      var px = prl[i].querySelector('.px'); if (px) px.textContent = fmtPx(it.p);
      if (typeof it.r === 'number' && isFinite(it.r)) {
        var rs = prl[i].querySelector(':scope > span:not(.px)');
        if (rs) setRet(rs, it.r);
        var card = prl[i].closest ? prl[i].closest('.tr') : null; if (card) card.setAttribute('data-ret', String(it.r));
      }
      n++;
    }
    var pxs = document.querySelectorAll('[data-jp-px]');
    for (i = 0; i < pxs.length; i++) { it = p.items[pxs[i].getAttribute('data-jp-px')]; if (it && it.p > 0) { pxs[i].textContent = fmtPx(it.p); n++; } }
    var rts = document.querySelectorAll('[data-jp-ret]');
    for (i = 0; i < rts.length; i++) {
      it = p.items[rts[i].getAttribute('data-jp-ret')];
      if (it && typeof it.r === 'number' && isFinite(it.r)) { var sp = rts[i].firstElementChild || rts[i]; setRet(sp, it.r); n++; }
    }
    var bs = document.querySelectorAll('[data-jp-basis]');                       // 정기 재빌드 기준 「전기간 평균」 병기 — 덮어쓴 종목은 숨김
    for (i = 0; i < bs.length; i++) { it = p.items[bs[i].getAttribute('data-jp-basis')]; if (it && typeof it.r === 'number' && isFinite(it.r)) bs[i].hidden = true; }
    var ups = document.querySelectorAll('[data-jp-upl]');                        // [BO-JOURNAL-REBUY-LINK-20270102] 이력 카드 「보유분 평가」 = 수량 × (현재가 − 진입 기준가)
    for (i = 0; i < ups.length; i++) {
      var u = ups[i], q = parseFloat(u.getAttribute('data-jp-q')), e0 = parseFloat(u.getAttribute('data-jp-e'));
      it = p.items[u.getAttribute('data-jp-upl')];
      if (!(it && it.p > 0 && q > 0 && e0 > 0)) continue;
      var amt = Math.round(q * (it.p - e0) * 100) / 100;
      u.textContent = fmtMoney(amt, true); u.classList.remove('pos', 'neg'); u.classList.add(amt >= 0 ? 'pos' : 'neg'); n++;
    }
    if (n) stamp(p, n);
  }

  // ── §3 차트 덧그림 ────────────────────────────────────────────────────────
  function utc(d) { var s = String(d || ''); return /^\d{8}$/.test(s) ? Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)) / 1000 : null; }
  function clearOv(H, slot) {
    try { if (slot.__jpl && H.cs) H.cs.removePriceLine(slot.__jpl); } catch (e) {}
    try { if (slot.__jps && H.chart) H.chart.removeSeries(slot.__jps); } catch (e) {}
    slot.__jpl = null; slot.__jps = null; slot.removeAttribute('data-jp-ov');
  }
  function drawOv(slot, p, it) {
    var H = slot.__mtc, lw = window.LightweightCharts;
    if (!H || H.state !== 'ok' || !H.cs || !H.chart || !H.D || !H.D.length || !lw) return false;
    clearOv(H, slot);
    var td = utc(p.d), lastBar = H.D[H.D.length - 1].time;
    if (td === null || lastBar >= td) return true;                         // 확정 봉(같은 날짜 이상)이 이미 있다 — 덧그림 없음(중복 0)
    var cs = getComputedStyle(slot), ink = cs.color || 'rgb(128,128,128)';
    var tag = '장중(미확정) ' + hhmm(Date.parse(p.asof));
    if (it.ov === 'bar' && it.o > 0 && it.h > 0 && it.l > 0 && it.p > 0) {
      var up = it.p >= it.o, col = up ? 'rgba(34,197,94,0.55)' : 'rgba(239,68,68,0.55)';
      var s = H.chart.addSeries(lw.CandlestickSeries, { priceLineVisible: false, lastValueVisible: false, upColor: col, downColor: col, borderUpColor: col, borderDownColor: col, wickUpColor: col, wickDownColor: col });
      s.setData([{ time: td, open: it.o, high: it.h, low: it.l, close: it.p }]);
      slot.__jps = s;
      slot.__jpl = H.cs.createPriceLine({ price: it.p, color: ink, lineWidth: 1, lineStyle: lw.LineStyle.Dotted, axisLabelVisible: true, title: tag });
      slot.setAttribute('data-jp-ov', 'bar');
    } else if (it.p > 0) {
      slot.__jpl = H.cs.createPriceLine({ price: it.p, color: ink, lineWidth: 1, lineStyle: lw.LineStyle.Dashed, axisLabelVisible: true, title: tag });
      slot.setAttribute('data-jp-ov', 'line');
    }
    return true;
  }
  function applyChart(p) {
    var slots = document.querySelectorAll('.mtc-slot[data-mtc-ticker]');
    for (var i = 0; i < slots.length; i++) (function (slot) {
      var it = p.items[(slot.getAttribute('data-mtc-ticker') || '').toUpperCase()];
      if (!it) return;
      var tries = 0;
      (function wait() {
        var H = slot.__mtc;
        if (H && H.state === 'ok') { try { drawOv(slot, p, it); } catch (e) {} return; }
        if (H && (H.state === 'none' || H.state === 'err') || ++tries > 80) return;       // 차트가 안 뜨면 덧그림도 없음
        setTimeout(wait, 500);
      })();
    })(slots[i]);
  }

  // [JOURNAL-CARD-PRICELINE-20261202] 마감 직후 정기 재빌드가 차트 종가 봉 반영 전이라 괄호를 못 만든 카드(.prl.pl2[data-jp-sd] 에 .dc 없음)는, 같은 세션의 마감 확정 p.json(final·d 일치)의 dc 로 괄호만 채운다
  //   (가격·손익 %는 페이지 값이 더 새 것이라 건드리지 않는다).
  //   [PRICELINE-FIX] 이제는 현재가·「진입가 대비」도 같은 마감 확정 값으로 맞춘다(빌드 값은 정규장 밖 토스 시세였다). 빌드 때 이미 종가 기준으로 그린 카드(data-jp-cl)는 건드리지 않는다.
  function fillFinal(p) {
    if (p.final !== true) return;
    var prl = document.querySelectorAll('.prl.pl2[data-jp-tk][data-jp-sd]:not([data-jp-cl])'), n = 0;
    for (var i = 0; i < prl.length; i++) {
      var el = prl[i], it = p.items[el.getAttribute('data-jp-tk')];
      if (!it || el.querySelector('.p1 .dc') || String(p.d) !== el.getAttribute('data-jp-sd')) continue;
      if (!(typeof it.dc === 'number' && isFinite(it.dc) && it.p > 0)) continue;
      applyPl2(el, it); n++;
    }
    if (n) stamp(p, n);
  }
  // ── [BO-DISPLAY-ACCURACY-R4-20261205] 일지 머리말(미장 .bosum[data-bos]) — 10분 가격 틱(p.json)마다 계좌 수익률·보유 종목 수익률·오늘 변동·구성·순자산·평가 기준 표기를 다시 계산한다(서버 호출·LLM 0).
  //   data-bos = {p 투입원금, o 기초 잔액, r 이관 후 실현, dc 배당−비용, h {티커:[수량,평단,빌드 시점 가격,직전 정규장 종가,그 세션 매수 수량,그 매수 평단]}}.
  //   p.items[티커].p(현재가)·.pc(직전 정규장 종가)가 있으면 그 값, 없으면 빌드 시점 값(현재가는 종가 대체로 센다). p.final = 마감 확정 → 「MM-DD 종가 기준」, 아니면 「현재가 기준 HH:MM」(25분 넘게 지연이면 「(지연)」).
  function fmtMoney(v, signed) { var a = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return (signed ? (v >= 0 ? '+' : '-') : (v < 0 ? '-' : '')) + '$' + a; }
  function setTxt(root, k, txt, v) {
    var el = root.querySelector('[data-bs="' + k + '"]'); if (!el) return;
    el.textContent = txt;
    if (typeof v === 'number' && (el.classList.contains('pos') || el.classList.contains('neg'))) { el.classList.remove('pos', 'neg'); el.classList.add(v >= 0 ? 'pos' : 'neg'); }
  }
  function applySum(p) {
    var roots = document.querySelectorAll('.bosum[data-bos]');
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i], d;
      try { d = JSON.parse(root.getAttribute('data-bos')); } catch (e) { continue; }
      if (!d || !d.h) continue;
      var unreal = 0, cost = 0, val = 0, sub = 0, any = 0, tchg = 0, tbase = 0, tmiss = 0, tk, h, it, px, pc, prior;
      for (tk in d.h) {
        if (!d.h.hasOwnProperty(tk)) continue;
        h = d.h[tk]; it = p.items[tk]; px = (it && it.p > 0) ? it.p : null;
        if (px === null) { px = h[2]; sub++; } else { any++; }
        if (!(px > 0)) continue;
        unreal += h[0] * (px - h[1]); cost += h[0] * h[1]; val += h[0] * px;
        if (it && it.p > 0) {                                                    // 오늘 = 이전부터 보유분 × (현재가 − 직전 정규장 종가) + 그 세션 매수분 × (현재가 − 체결 평단)
          pc = (it.pc > 0) ? it.pc : h[3]; prior = h[0] - (h[4] || 0);
          if (!(pc > 0) && prior > 1e-9) { tmiss++; continue; }
          tchg += (prior > 1e-9 ? prior * (px - pc) : 0) + (h[4] || 0) * (px - (h[5] || 0));
          tbase += (prior > 1e-9 ? prior * pc : 0) + (h[4] || 0) * (h[5] || 0);
        } else { tmiss++; }
      }
      if (!any) continue;                                                       // 이번 p.json 에 보유 종목이 하나도 없으면 빌드 값 그대로
      var pnl = d.o + d.r + d.dc + unreal, pct = d.p ? pnl / d.p * 100 : null;
      var a = Date.parse(p.asof), late = (Date.now() - a) > LAG_MS && !p.final, lab;
      var m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(p.d || ''));
      lab = (p.final && m) ? (m[2] + '-' + m[3] + ' 종가 기준') : ('현재가 기준 ' + hhmm(a) + (late ? ' (지연)' : ''));
      if (sub) lab += ' (잠정, ' + sub + '종 종가 대체)';
      setTxt(root, 'pct', pct === null ? '—' : fmtRet(pct), pct === null ? undefined : pct);
      setTxt(root, 'pnl', fmtMoney(pnl, true), pnl);
      setTxt(root, 'unreal', fmtMoney(unreal, true), unreal);
      setTxt(root, 'unreal2', fmtMoney(unreal, true), unreal);
      setTxt(root, 'holdret', cost ? fmtRet(unreal / cost * 100) : '—', cost ? unreal : undefined);
      setTxt(root, 'holdcost', fmtMoney(cost, false));
      if (tbase > 0) setTxt(root, 'today', fmtMoney(tchg, true) + ' (' + fmtRet(tchg / tbase * 100) + ')', tchg);
      setTxt(root, 'net', fmtMoney(d.p + pnl, false));
      setTxt(root, 'basis', lab);
      root.setAttribute('title', '장중 가격 — 메리츠 보유 시세(10분 간격)에서 가져온 값으로 다시 계산했습니다. 정기 재빌드 때 서버 계산 값으로 돌아옵니다.');
    }
  }
  // ── [BO-JOURNAL-LAYOUT-R1-20261205 §1④] 갱신 시각 — 맨 위 제목 줄 오른쪽 「갱신 MM-DD HH:MM」(KST)을 가격 틱의 기준 시각으로 다시 쓴다(머리말 안 「갱신」은 없앴다).
  function mdhm(ms) {
    try {
      var o = {}; new Intl.DateTimeFormat('en-GB', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' }).formatToParts(new Date(ms)).forEach(function (x) { o[x.type] = x.value; });
      return o.month + '-' + o.day + ' ' + o.hour + ':' + o.minute;
    } catch (e) { var d = new Date(ms + 9 * 3600000); return ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2) + ' ' + ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2); }
  }
  function stampUpd(p) {
    var u = document.querySelector('[data-jp-upd]');
    if (u) u.textContent = '갱신 ' + mdhm(Date.parse(p.asof));
  }
  function apply(p) {
    if (!ok(p)) return;
    if (!fresh(p)) { if (CFG.price) { try { fillFinal(p); } catch (e) {} } return; }
    last = p;
    if (CFG.price) { try { applyPrice(p); } catch (e) {} try { applySum(p); } catch (e) {} try { stampUpd(p); } catch (e) {} }
    if (CFG.chart) { try { applyChart(p); } catch (e) {} }
  }
  function load() {
    var u = CFG.u + (CFG.u.indexOf('?') < 0 ? '?' : '&') + 't=' + Math.floor(Date.now() / 60000);
    try {
      fetch(u, { cache: 'no-store', credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (p) { try { apply(p); } catch (e) {} }).catch(function () {});
    } catch (e) {}
  }
  function start() {
    load();
    if (!timer) timer = setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);   // 열어 둔 화면은 5분마다 다시 읽는다
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
