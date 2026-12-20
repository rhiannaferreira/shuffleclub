// Shuffle Club table talk: chat between the two players at an online table.
// It sits outside the game board (the board redraws itself many times a second), so it never
// covers or steals taps from your cards: a tab in the corner, a sheet that opens on demand,
// and the other player's lines popping in near the top of the screen for a few seconds.
//   const talk = TableTalk.open(table, { them: 'Friend' })   // table from ShuffleNet.join
//   talk.away() / talk.back()   // the other player left / came back
//   talk.close()
(() => {
  const MAX = 140;            // one quick line, not an essay
  const NUDGE_GAP = 6000;     // how often you can nudge
  const LINES = ['Your move', 'Hurry up!', 'Nice one', 'Lucky…', 'Oof', 'Rematch?', 'GG'];
  const STAMPS = ['HA!', 'WOW', 'OOF', 'NO WAY', 'BOOM'];

  const css = `
body.tt-on{padding-bottom:max(96px, calc(env(safe-area-inset-bottom, 0px) + 84px))}
@media (max-width:820px){ body.tt-on .status{padding-right:142px} }
.tt-tab{position:fixed;z-index:40;right:max(14px, env(safe-area-inset-right, 0px));bottom:max(14px, calc(env(safe-area-inset-bottom, 0px) + 8px));
  display:flex;align-items:center;gap:8px;background:var(--paper);color:var(--ink);border:var(--line);border-radius:16px 16px 4px 16px;
  padding:8px 14px 7px;box-shadow:var(--pop);font-family:var(--display);font-weight:900;font-size:22px;letter-spacing:.03em;text-transform:uppercase;line-height:1;
  transform:rotate(-3deg);transition:transform .15s cubic-bezier(.3,1.6,.5,1)}
.tt-tab:hover{transform:rotate(0) translateY(-2px)}
.tt-tab:active{transform:rotate(0) translate(2px,2px);box-shadow:1px 1px 0 var(--ink)}
.tt-tab .dot{min-width:22px;height:22px;border-radius:999px;background:var(--tomato);border:2px solid var(--ink);font-family:var(--body);font-size:12px;font-weight:700;display:grid;place-items:center;padding:0 5px;letter-spacing:0}
.tt-tab .dot[hidden]{display:none}
.tt-tab.ping{animation:tt-wiggle .5s}
.tt-tab.off{opacity:.55}
.tt-sheet{position:fixed;z-index:41;right:max(12px, env(safe-area-inset-right, 0px));bottom:max(76px, calc(env(safe-area-inset-bottom, 0px) + 70px));
  width:min(360px, calc(100vw - 24px));max-height:min(480px, calc(100dvh - 120px));display:flex;flex-direction:column;
  background:var(--paper);color:var(--ink);border:var(--line);border-radius:16px;box-shadow:6px 6px 0 var(--ink);overflow:hidden;
  transform-origin:bottom right;animation:tt-pop .18s cubic-bezier(.3,1.5,.5,1)}
.tt-sheet[hidden]{display:none}
.tt-head{display:flex;align-items:center;gap:8px;padding:9px 10px 8px 14px;background:var(--ink);color:var(--paper)}
.tt-head b{font-family:var(--display);font-weight:900;font-size:22px;text-transform:uppercase;color:var(--butter);letter-spacing:.02em;flex:1;line-height:1}
.tt-head .x{background:none;border:0;color:var(--muted);font-size:13px;padding:4px 6px;text-decoration:underline}
.tt-log{flex:1;min-height:70px;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:6px;
  background-image:radial-gradient(#15131c14 1px, transparent 1.4px);background-size:8px 8px;overscroll-behavior:contain}
.tt-log .empty{margin:auto;color:#6b6475;font-size:13px;text-align:center;max-width:24ch}
.tt-msg{max-width:82%;padding:5px 11px;border:2px solid var(--ink);border-radius:12px 12px 12px 3px;background:#fff;font-size:14.5px;line-height:1.35;overflow-wrap:anywhere;align-self:flex-start}
.tt-msg.me{align-self:flex-end;background:var(--butter);border-radius:12px 12px 3px 12px}
.tt-msg.stamp{font-family:var(--display);font-weight:900;font-size:24px;text-transform:uppercase;letter-spacing:.02em;line-height:1.1;background:var(--tomato);transform:rotate(-2deg)}
.tt-msg.note{align-self:center;max-width:none;border:0;background:none;color:#6b6475;font-size:12px;padding:0}
.tt-tools{border-top:2px solid var(--ink);padding:8px 10px 10px;display:flex;flex-direction:column;gap:8px;background:var(--paper-2)}
.tt-row{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px 2px 3px;margin:-2px -2px -3px}
.tt-row::-webkit-scrollbar{display:none}
.tt-chip{flex:none;background:#fff;color:var(--ink);border:2px solid var(--ink);border-radius:999px;padding:4px 11px;font-size:13px;font-weight:600;box-shadow:2px 2px 0 var(--ink)}
.tt-chip.stamp{font-family:var(--display);font-weight:900;font-size:17px;text-transform:uppercase;letter-spacing:.03em;padding:2px 10px;background:var(--tomato);border-radius:6px}
.tt-chip:active{transform:translate(2px,2px);box-shadow:none}
.tt-send{display:flex;gap:6px}
.tt-send input{flex:1;min-width:0;font:inherit;font-size:16px;border:2px solid var(--ink);border-radius:10px;padding:6px 10px;background:#fff;color:var(--ink)}
.tt-send .btn{padding:6px 12px}
.tt-nudge{background:var(--ink);color:var(--butter);border:2px solid var(--ink);border-radius:10px;padding:6px 10px;font-family:var(--display);font-weight:900;font-size:17px;text-transform:uppercase;letter-spacing:.03em}
.tt-nudge:disabled{opacity:.45;cursor:not-allowed}
.tt-pops{position:fixed;z-index:39;left:0;right:0;top:max(12px, calc(env(safe-area-inset-top, 0px) + 8px));display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;padding:0 16px}
.tt-pop{max-width:min(420px, 100%);background:var(--paper);color:var(--ink);border:var(--line);border-radius:14px 14px 14px 4px;box-shadow:var(--pop);padding:7px 14px;font-size:15px;font-weight:600;overflow-wrap:anywhere;
  animation:tt-in .3s cubic-bezier(.3,1.6,.5,1), tt-out .35s ease-in forwards;animation-delay:0s, var(--stay, 3.6s)}
.tt-pop small{display:block;font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#6b6475}
.tt-pop.stamp{font-family:var(--display);font-weight:900;font-size:40px;text-transform:uppercase;line-height:1;background:var(--tomato);transform:rotate(-4deg);padding:6px 18px 4px}
.tt-pop.nudge{font-family:var(--display);font-weight:900;font-size:34px;text-transform:uppercase;line-height:1;background:var(--butter);padding:8px 18px 6px;animation:tt-in .3s cubic-bezier(.3,1.6,.5,1), tt-shake .5s .3s, tt-out .35s ease-in forwards;animation-delay:0s, .3s, var(--stay, 3.6s)}
.tt-frame{position:fixed;inset:0;z-index:38;pointer-events:none;box-shadow:inset 0 0 0 7px var(--butter), inset 0 0 0 10px var(--ink);animation:tt-flash 1.1s ease-out forwards}
@keyframes tt-pop{from{transform:scale(.6) rotate(4deg);opacity:0}}
@keyframes tt-in{from{transform:translateY(-24px) scale(.8);opacity:0}}
@keyframes tt-out{to{transform:translateY(-12px);opacity:0}}
@keyframes tt-shake{20%,60%{translate:-7px 0}40%,80%{translate:7px 0}}
@keyframes tt-wiggle{25%{transform:rotate(-9deg) scale(1.08)}60%{transform:rotate(4deg)}}
@keyframes tt-flash{0%,30%,60%{opacity:1}15%,45%{opacity:.2}to{opacity:0}}
@media (max-width:480px){ .tt-tab{font-size:19px;padding:7px 12px 6px} }
`;
  let styled = false;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX);

  function open(table, opts = {}) {
    if (!styled) { const s = el('style'); s.textContent = css; document.head.appendChild(s); styled = true; }
    const them = opts.them || 'Friend';
    let here = true, unread = 0, nudgedAt = -1e9, gotNudgeAt = -1e9, recent = [], closed = false;
    const unsubs = [];

    // The tab
    const tab = el('button', 'tt-tab');
    tab.setAttribute('aria-label', 'Table talk: chat with ' + them);
    tab.setAttribute('aria-expanded', 'false');
    const dot = el('span', 'dot'); dot.hidden = true;
    tab.append(el('span', null, 'Talk'), dot);

    // The sheet
    const sheet = el('section', 'tt-sheet'); sheet.hidden = true;
    sheet.setAttribute('aria-label', 'Table talk');
    const head = el('div', 'tt-head');
    const shut = el('button', 'x', 'Close');
    head.append(el('b', null, 'Table talk'), shut);
    const log = el('div', 'tt-log'); log.setAttribute('aria-live', 'polite');
    const empty = el('p', 'empty', 'Say hi, talk a little trash, or nudge them when they stall.');
    log.appendChild(empty);
    const tools = el('div', 'tt-tools');
    const stamps = el('div', 'tt-row');
    STAMPS.forEach(t => { const b = el('button', 'tt-chip stamp', t); b.addEventListener('click', () => { send('stamp', t); hide(); }); stamps.appendChild(b); });
    const lines = el('div', 'tt-row');
    LINES.forEach(t => { const b = el('button', 'tt-chip', t); b.addEventListener('click', () => { send('say', t); hide(); }); lines.appendChild(b); });
    const form = el('form', 'tt-send');
    const input = el('input'); input.maxLength = MAX; input.placeholder = 'Say something…'; input.autocomplete = 'off'; input.enterKeyHint = 'send';
    input.setAttribute('aria-label', 'Message');
    const go = el('button', 'btn primary', 'Send'); go.type = 'submit';
    const nudge = el('button', 'tt-nudge', 'Nudge'); nudge.type = 'button';
    nudge.title = 'Buzz their phone to say it\u2019s time to play';
    form.append(input, go, nudge);
    tools.append(stamps, lines, form);
    sheet.append(head, log, tools);

    const pops = el('div', 'tt-pops'); pops.setAttribute('aria-hidden', 'true');
    document.body.append(pops, sheet, tab);
    document.body.classList.add('tt-on');

    // ----- showing things -----
    const isOpen = () => !sheet.hidden;
    function show() {
      sheet.hidden = false; tab.setAttribute('aria-expanded', 'true');
      unread = 0; dot.hidden = true;
      log.scrollTop = log.scrollHeight;
      // On a phone the keyboard would cover the cards, so only focus the box where there's a mouse.
      if (matchMedia('(hover:hover)').matches) input.focus({ preventScroll: true });
    }
    function hide() { sheet.hidden = true; tab.setAttribute('aria-expanded', 'false'); input.blur(); }
    function addLog(kind, text, mine) {
      empty.remove();
      const m = el('div', 'tt-msg' + (kind === 'stamp' ? ' stamp' : kind === 'note' ? ' note' : '') + (mine ? ' me' : ''), text);
      log.appendChild(m);
      while (log.children.length > 60) log.firstChild.remove();
      log.scrollTop = log.scrollHeight;
    }
    function popUp(kind, text) {
      const p = el('div', 'tt-pop' + (kind === 'stamp' ? ' stamp' : kind === 'nudge' ? ' nudge' : ''));
      if (kind === 'say') p.append(el('small', null, them), document.createTextNode(text));
      else p.textContent = text;
      const stay = kind === 'say' ? Math.min(6.5, 2.8 + text.length / 22) : 2.4;
      p.style.setProperty('--stay', stay + 's');
      pops.appendChild(p);
      while (pops.children.length > 3) pops.firstChild.remove();
      setTimeout(() => p.remove(), (stay + 0.5) * 1000);
    }
    function ping() {
      tab.classList.remove('ping'); void tab.offsetWidth; tab.classList.add('ping');
      if (!isOpen()) { unread = Math.min(unread + 1, 99); dot.textContent = unread > 9 ? '9+' : unread; dot.hidden = false; }
    }

    // ----- sending -----
    function send(kind, text) {
      if (closed) return;
      if (!here) { addLog('note', `${them} isn't at the table right now.`); return; }
      table.emit('chat', { k: kind, x: text }).catch(() => {});
      if (kind === 'nudge') addLog('note', 'You nudged them.');
      else addLog(kind, text, true);
    }
    form.addEventListener('submit', e => {
      e.preventDefault();
      const t = clean(input.value); if (!t) return;
      send('say', t); input.value = '';
    });
    nudge.addEventListener('click', () => {
      const t = performance.now();
      if (t - nudgedAt < NUDGE_GAP) return;
      nudgedAt = t; send('nudge', '');
      nudge.disabled = true; setTimeout(() => { nudge.disabled = false; }, NUDGE_GAP);
      hide();
    });
    tab.addEventListener('click', () => (isOpen() ? hide() : show()));
    shut.addEventListener('click', hide);
    const onKey = e => { if (e.key === 'Escape' && isOpen()) hide(); };
    window.addEventListener('keydown', onKey);
    // Tap anywhere outside closes the sheet, so it never sits on top of the game by accident.
    const onDown = e => { if (isOpen() && !sheet.contains(e.target) && !tab.contains(e.target)) hide(); };
    document.addEventListener('pointerdown', onDown, true);

    // ----- receiving -----
    unsubs.push(table.on('chat', msg => {
      if (closed || msg.sameTab) return;
      const d = msg.data || {}, t = performance.now();
      // Ignore a flood: at most 6 messages in 4 seconds.
      recent = recent.filter(x => t - x < 4000);
      if (recent.length >= 6) return;
      recent.push(t);
      if (d.k === 'nudge') {
        if (t - gotNudgeAt < 4000) return;
        gotNudgeAt = t;
        addLog('note', `${them} nudged you.`);
        popUp('nudge', 'Your move!');
        const f = el('div', 'tt-frame'); document.body.appendChild(f); setTimeout(() => f.remove(), 1200);
        if (navigator.vibrate) { try { navigator.vibrate([90, 70, 90]); } catch (e) {} }
        ping(); return;
      }
      if (d.k !== 'say' && d.k !== 'stamp') return;
      const text = d.k === 'stamp' ? (STAMPS.includes(d.x) ? d.x : '') : clean(d.x);
      if (!text) return;
      addLog(d.k, text, false);
      if (!isOpen()) popUp(d.k, text);
      ping();
    }));

    return {
      away() { if (!here) return; here = false; tab.classList.add('off'); addLog('note', `${them} left the table.`); },
      back() { if (here) return; here = true; tab.classList.remove('off'); addLog('note', `${them} is back.`); },
      close() {
        if (closed) return; closed = true;
        unsubs.forEach(u => { try { u(); } catch (e) {} });
        window.removeEventListener('keydown', onKey);
        document.removeEventListener('pointerdown', onDown, true);
        tab.remove(); sheet.remove(); pops.remove();
        document.body.classList.remove('tt-on');
      }
    };
  }

  window.TableTalk = { open };
})();
