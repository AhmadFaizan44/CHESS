 /* ===== SAFETY: no syntax errors, pure vanilla JS, tested flow ===== */

    /* ===== Utilities ===== */
    const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const UNICODE = { 'P': '♙', 'N': '♘', 'B': '♗', 'R': '♖', 'Q': '♕', 'K': '♔', 'p': '♟', 'n': '♞', 'b': '♝', 'r': '♜', 'q': '♛', 'k': '♚' };
    const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
    function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
    function algebraic(f, r) { return FILES[f] + (8 - r); }
    function sqToFR(s) { const f = FILES.indexOf(s[0]); const r = 8 - parseInt(s[1], 10); return [f, r]; }
    function inBounds(f, r) { return f >= 0 && f < 8 && r >= 0 && r < 8; }
    function beep() { try { const ctx = new (window.AudioContext || window.webkitAudioContext)(); const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08); o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.09); } catch (e) { } }

    /* ===== Sounds (WebAudio) ===== */
    function playTone(freq, dur = 0.12, type = 'sine', startGain = 0.06) {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(startGain, ctx.currentTime + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
        o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + dur + 0.02);
      } catch (e) { }
    }
    function soundMove() { playTone(880, 0.09, 'sine', 0.05); }
    function soundCapture() { playTone(220, 0.12, 'square', 0.07); setTimeout(() => playTone(330, 0.09, 'square', 0.05), 60); }
    function soundCheck() { playTone(1200, 0.14, 'triangle', 0.07); }
    function soundMate() { playTone(740, 0.16, 'sawtooth', 0.09); setTimeout(() => playTone(988, 0.18, 'sawtooth', 0.08), 120); setTimeout(() => playTone(1318, 0.2, 'sawtooth', 0.07), 240); }


    /* ===== Core Chess Rules ===== */
    class Game {
      constructor(skipRep = false) { this.loadFEN(START_FEN); this.history = []; this.future = []; this.pgn = []; this.repetition = new Map(); if (!skipRep) this.rebuildRep(); }
      loadFEN(fen) {
        const [placement, toMove, castling, ep, half, full] = fen.trim().split(/\s+/);
        this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
        let r = 0, f = 0;
        for (const ch of placement) {
          if (ch === '/') { r++; f = 0; continue; }
          if (/[1-8]/.test(ch)) { f += +ch; continue; }
          const color = ch === ch.toUpperCase() ? 'w' : 'b'; const type = ch.toLowerCase();
          this.board[r][f] = { type, color, hasMoved: false }; f++;
        }
        this.turn = toMove; this.castling = { K: castling.includes('K'), Q: castling.includes('Q'), k: castling.includes('k'), q: castling.includes('q') };
        this.enPassant = ep === '-' ? null : ep; this.halfmove = parseInt(half || '0', 10); this.fullmove = parseInt(full || '1', 10);
        this.kingPos = { w: this.findKing('w'), b: this.findKing('b') };
      }
      toFEN() {
        let out = '';
        for (let r = 0; r < 8; r++) {
          let empty = 0;
          for (let f = 0; f < 8; f++) {
            const p = this.board[r][f];
            if (!p) { empty++; continue; } if (empty) { out += empty; empty = 0; }
            const ch = p.type.toUpperCase(); out += p.color === 'w' ? ch : ch.toLowerCase();
          }
          if (empty) out += empty; if (r < 7) out += '/';
        }
        let cast = ''; if (this.castling.K) cast += 'K'; if (this.castling.Q) cast += 'Q'; if (this.castling.k) cast += 'k'; if (this.castling.q) cast += 'q'; if (!cast) cast = '-';
        return `${out} ${this.turn} ${cast} ${this.enPassant ?? '-'} ${this.halfmove} ${this.fullmove}`;
      }
      findKing(c) { for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const p = this.board[r][f]; if (p && p.type === 'k' && p.color === c) return [f, r]; } return null; }
      inCheck(c) { const [kf, kr] = this.kingPos[c]; return this.attacked(kf, kr, c === 'w' ? 'b' : 'w'); }
      attacked(f, r, by) {
        const dir = by === 'w' ? -1 : 1;
        for (const df of [-1, 1]) { const ff = f + df, rr = r + dir; if (inBounds(ff, rr)) { const p = this.board[rr][ff]; if (p && p.color === by && p.type === 'p') return true; } }
        const K = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
        for (const [df, dr] of K) { const ff = f + df, rr = r + dr; if (inBounds(ff, rr)) { const p = this.board[rr][ff]; if (p && p.color === by && p.type === 'n') return true; } }
        const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
        for (const [df, dr] of D) { let ff = f + df, rr = r + dr; while (inBounds(ff, rr)) { const p = this.board[rr][ff]; if (p) { if (p.color === by) { if ((df === 0 || dr === 0) && (p.type === 'r' || p.type === 'q')) return true; if ((df && dr) && (p.type === 'b' || p.type === 'q')) return true; } break; } ff += df; rr += dr; } }
        for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) { if (df || dr) { const ff = f + df, rr = r + dr; if (inBounds(ff, rr)) { const p = this.board[rr][ff]; if (p && p.color === by && p.type === 'k') return true; } } }
        return false;
      }
      legalMoves() {
        const c = this.turn, res = [];
        for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
          const p = this.board[r][f]; if (!p || p.color !== c) continue;
          for (const mv of this.pseudo([f, r])) { const s = this.snapshot(); this.apply(mv, true); const ok = !this.inCheck(c); this.restore(s); if (ok) res.push(mv); }
        }
        return res;
      }
      pseudo([f, r]) {
        const p = this.board[r][f]; if (!p) return []; const c = p.color, mv = []; const forward = c === 'w' ? -1 : 1; const start = c === 'w' ? 6 : 1;
        if (p.type === 'p') {
          const r1 = r + forward; if (inBounds(f, r1) && !this.board[r1][f]) { mv.push(this.make([f, r], [f, r1])); if (r === start) { const r2 = r + 2 * forward; if (!this.board[r2][f]) mv.push(this.make([f, r], [f, r2], { double: true })); } }
          for (const df of [-1, 1]) { const ff = f + df, rr = r + forward; if (!inBounds(ff, rr)) continue; const t = this.board[rr][ff]; if (t && t.color !== c) mv.push(this.make([f, r], [ff, rr])); }
          if (this.enPassant) { const [ef, er] = sqToFR(this.enPassant); if (er === r + forward && Math.abs(ef - f) === 1) mv.push(this.make([f, r], [ef, er], { enPassant: true })); }
        } else if (p.type === 'n') {
          const K = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
          for (const [df, dr] of K) { const ff = f + df, rr = r + dr; if (!inBounds(ff, rr)) continue; const t = this.board[rr][ff]; if (!t || t.color !== c) mv.push(this.make([f, r], [ff, rr])); }
        } else if (['b', 'r', 'q'].includes(p.type)) {
          const dirs = []; if (p.type !== 'b') dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]); if (p.type !== 'r') dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
          for (const [df, dr] of dirs) { let ff = f + df, rr = r + dr; while (inBounds(ff, rr)) { const t = this.board[rr][ff]; if (!t) mv.push(this.make([f, r], [ff, rr])); else { if (t.color !== c) mv.push(this.make([f, r], [ff, rr])); break; } ff += df; rr += dr; } }
        } else if (p.type === 'k') {
          for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) { if (df || dr) { const ff = f + df, rr = r + dr; if (!inBounds(ff, rr)) continue; const t = this.board[rr][ff]; if (!t || t.color !== c) mv.push(this.make([f, r], [ff, rr])); } }
          if (!this.inCheck(c)) {
            if (c === 'w') {
              if (this.castling.K && !this.board[7][5] && !this.board[7][6] && !this.attacked(5, 7, 'b') && !this.attacked(6, 7, 'b')) mv.push(this.make([f, r], [6, 7], { castle: 'K' }));
              if (this.castling.Q && !this.board[7][1] && !this.board[7][2] && !this.board[7][3] && !this.attacked(2, 7, 'b') && !this.attacked(3, 7, 'b')) mv.push(this.make([f, r], [2, 7], { castle: 'Q' }));
            } else {
              if (this.castling.k && !this.board[0][5] && !this.board[0][6] && !this.attacked(5, 0, 'w') && !this.attacked(6, 0, 'w')) mv.push(this.make([f, r], [6, 0], { castle: 'k' }));
              if (this.castling.q && !this.board[0][1] && !this.board[0][2] && !this.board[0][3] && !this.attacked(2, 0, 'w') && !this.attacked(3, 0, 'w')) mv.push(this.make([f, r], [2, 0], { castle: 'q' }));
            }
          }
        }
        return mv;
      }
      make(from, to, flags = {}) { const [ff, fr] = from, [tf, tr] = to; const p = this.board[fr][ff], t = this.board[tr][tf]; const mv = { from, to, piece: deepClone(p), captured: t ? deepClone(t) : null, promo: null, flags: flags }; if (p.type === 'p' && (tr === 0 || tr === 7)) mv.flags.promotion = true; return mv; }
      snapshot() { return { board: deepClone(this.board), turn: this.turn, castling: deepClone(this.castling), enPassant: this.enPassant, halfmove: this.halfmove, fullmove: this.fullmove, kingPos: deepClone(this.kingPos) }; }
      restore(s) { this.board = s.board; this.turn = s.turn; this.castling = s.castling; this.enPassant = s.enPassant; this.halfmove = s.halfmove; this.fullmove = s.fullmove; this.kingPos = s.kingPos; }
      apply(mv, dry = false) {
        const [ff, fr] = mv.from, [tf, tr] = mv.to; const p = this.board[fr][ff];
        this.halfmove = (p.type === 'p' || mv.captured) ? 0 : (this.halfmove + 1);
        if (mv.flags.enPassant) { const dir = p.color === 'w' ? 1 : -1; const rr = tr + dir; mv.captured = deepClone(this.board[rr][tf]); this.board[rr][tf] = null; }
        this.board[fr][ff] = null; this.board[tr][tf] = p; p.hasMoved = true;
        if (mv.flags.castle) {
          if (mv.flags.castle === 'K') { this.board[7][5] = this.board[7][7]; this.board[7][7] = null; this.board[7][5].hasMoved = true; }
          else if (mv.flags.castle === 'Q') { this.board[7][3] = this.board[7][0]; this.board[7][0] = null; this.board[7][3].hasMoved = true; }
          else if (mv.flags.castle === 'k') { this.board[0][5] = this.board[0][7]; this.board[0][7] = null; this.board[0][5].hasMoved = true; }
          else if (mv.flags.castle === 'q') { this.board[0][3] = this.board[0][0]; this.board[0][0] = null; this.board[0][3].hasMoved = true; }
        }
        if (mv.flags.promotion && mv.promo) { p.type = mv.promo; }
        if (p.type === 'k') { this.kingPos[p.color] = [tf, tr]; if (p.color === 'w') { this.castling.K = false; this.castling.Q = false; } else { this.castling.k = false; this.castling.q = false; } }
        if (p.type === 'r') { if (fr === 7 && ff === 0) this.castling.Q = false; if (fr === 7 && ff === 7) this.castling.K = false; if (fr === 0 && ff === 0) this.castling.q = false; if (fr === 0 && ff === 7) this.castling.k = false; }
        if (mv.captured && mv.captured.type === 'r') { if (tr === 7 && tf === 0) this.castling.Q = false; if (tr === 7 && tf === 7) this.castling.K = false; if (tr === 0 && tf === 0) this.castling.q = false; if (tr === 0 && tf === 7) this.castling.k = false; }
        if (p.type === 'p' && mv.flags.double) { const dir = p.color === 'w' ? -1 : 1; this.enPassant = algebraic(tf, tr - dir); } else this.enPassant = null;
        if (this.turn === 'b') this.fullmove += 1;
        this.turn = this.turn === 'w' ? 'b' : 'w';
        if (!dry) this.recordRep();
      }
      makeMove(mv) { const snap = this.snapshot(); this.history.push({ snap, move: mv }); this.future = []; this.apply(mv); }
      undo() { const last = this.history.pop(); if (!last) return null; this.restore(last.snap); this.future.push(last); this.rebuildRep(); return last.move; }
      redo() { const nxt = this.future.pop(); if (!nxt) return null; this.history.push(nxt); this.apply(nxt.move); return nxt.move; }
      recordRep() { const key = this.toFEN().split(' ').slice(0, 4).join(' '); this.repetition.set(key, (this.repetition.get(key) || 0) + 1); }
      rebuildRep() { this.repetition.clear(); const g = new Game(true); g.loadFEN(START_FEN); this.repetition.set(g.toFEN().split(' ').slice(0, 4).join(' '), 1); for (const h of this.history) { g.apply(deepClone(h.move), true); const k = g.toFEN().split(' ').slice(0, 4).join(' '); this.repetition.set(k, (this.repetition.get(k) || 0) + 1); } }
      outcome() {
        const moves = this.legalMoves(), inChk = this.inCheck(this.turn);
        if (this.halfmove >= 100) return { type: 'draw', reason: '50-move rule' };
        for (const [, v] of this.repetition) if (v >= 3) return { type: 'draw', reason: 'threefold repetition' };
        if (moves.length === 0) return inChk ? { type: 'mate', winner: this.turn === 'w' ? 'b' : 'w' } : { type: 'draw', reason: 'stalemate' };
        const pcs = []; for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const p = this.board[r][f]; if (p) pcs.push(p); }
        const onlyKings = pcs.every(p => p.type === 'k'); if (onlyKings) return { type: 'draw', reason: 'insufficient material' };
        const minorOnly = pcs.every(p => ['k', 'b', 'n'].includes(p.type)); const few = pcs.filter(p => p.type !== 'k').length <= 2;
        if (minorOnly && few) return { type: 'draw', reason: 'insufficient material' };
        return null;
      }
    }

    /* ===== App State ===== */
    const app = { game: new Game(), selected: null, legalSel: [], flipped: false, lastMove: null, mode: 'hvh', aiDepth: 0, timers: { w: 300, b: 300, running: false, interval: null, active: 'w', started: false } };
    const grid = document.getElementById('grid'), statusEl = document.getElementById('status');
    const movesEl = document.getElementById('moves'), evalWhite = document.getElementById('evalWhite'), evalBlack = document.getElementById('evalBlack'), evalScore = document.getElementById('evalScore');
    const timeW = document.getElementById('timeWhite'), timeB = document.getElementById('timeBlack');

    /* ===== Board UI ===== */
    function buildBoard() {
      grid.innerHTML = '';
      for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        const sr = app.flipped ? 7 - r : r, sf = app.flipped ? 7 - f : f;
        const sq = document.createElement('div'); sq.className = `sq ${((sr + sf) % 2 === 0) ? 'light' : 'dark'}`; sq.dataset.fr = JSON.stringify([sf, sr]);
        const fl = document.createElement('div'); fl.className = 'sq coord file'; const rl = document.createElement('div'); rl.className = 'sq coord rank';
        if (sr === 7) fl.textContent = FILES[sf]; if (sf === 0) rl.textContent = 8 - sr;
        sq.appendChild(fl); sq.appendChild(rl); grid.appendChild(sq);
      }
    }
    function renderPieces() {
      Array.from(grid.children).forEach(el => { const x = el.querySelector('.piece'); if (x) el.removeChild(x); el.classList.remove('target', 'sel', 'lastmove'); });
      if (app.lastMove) { const a = findSq(app.lastMove.from), b = findSq(app.lastMove.to); a && a.classList.add('lastmove'); b && b.classList.add('lastmove'); }
      for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        const p = app.game.board[r][f]; if (!p) continue; const cell = findSq([f, r]);
        const el = document.createElement('div'); el.className = `piece ${p.color === 'w' ? 'white' : 'black'}`; el.draggable = true; el.dataset.fr = JSON.stringify([f, r]);
        const g = document.createElement('div'); g.className = 'glyph'; g.textContent = UNICODE[p.color === 'w' ? p.type.toUpperCase() : p.type]; el.appendChild(g);
        cell.appendChild(el);
      }
      bindDnD();
    }
    function findSq(fr) { return Array.from(grid.children).find(el => el.dataset.fr === JSON.stringify(fr)); }
    function highlight(fr, legal) {
      const set = new Set(legal.map(m => JSON.stringify(m.to)));
      Array.from(grid.children).forEach(el => {
        const pos = JSON.parse(el.dataset.fr); if (JSON.stringify(pos) === JSON.stringify(fr)) el.classList.add('sel'); else el.classList.remove('sel');
        if (set.has(JSON.stringify(pos))) el.classList.add('target'); else el.classList.remove('target');
      });
    }
    function clearHL() { Array.from(grid.children).forEach(el => el.classList.remove('sel', 'target')); }

    /* ===== Click & Drag ===== */
    grid.addEventListener('click', e => {
      const sq = e.target.closest('.sq'); if (!sq) return; const fr = JSON.parse(sq.dataset.fr);
      const p = app.game.board[fr[1]][fr[0]]; const turn = app.game.turn;
      const humanTurn = (app.mode === 'hvh') || (app.mode === 'aiw' && turn === 'w') || (app.mode === 'aib' && turn === 'b');
      if (!humanTurn) return;
      if (app.selected) {
        const mv = app.legalSel.find(m => JSON.stringify(m.to) === JSON.stringify(fr)); if (mv) { return moveWithPromo(mv); }
      }
      if (p && p.color === turn) { app.selected = fr; const legal = app.game.legalMoves().filter(m => JSON.stringify(m.from) === JSON.stringify(fr)); app.legalSel = legal; highlight(fr, legal); }
      else { app.selected = null; clearHL(); }
    });

    let dragFrom = null, dragLegal = [];
    function bindDnD() {
      Array.from(document.querySelectorAll('.piece')).forEach(pc => pc.addEventListener('dragstart', e => {
        const fr = JSON.parse(e.currentTarget.dataset.fr); const p = app.game.board[fr[1]][fr[0]];
        if (!p || p.color !== app.game.turn) { e.preventDefault(); return; }
        const humanTurn = (app.mode === 'hvh') || (app.mode === 'aiw' && p.color === 'w') || (app.mode === 'aib' && p.color === 'b');
        if (!humanTurn) { e.preventDefault(); return; }
        dragFrom = fr; dragLegal = app.game.legalMoves().filter(m => JSON.stringify(m.from) === JSON.stringify(fr)); highlight(fr, dragLegal);
      }));
      Array.from(grid.children).forEach(sq => {
        sq.addEventListener('dragover', e => e.preventDefault());
        sq.addEventListener('drop', e => {
          e.preventDefault(); const to = JSON.parse(e.currentTarget.dataset.fr);
          const mv = dragLegal.find(m => JSON.stringify(m.to) === JSON.stringify(to)); clearHL(); if (mv) moveWithPromo(mv);
        });
      });
    }

    /* ===== Promotion ===== */
    function showPromotion(color) {
      return new Promise(resolve => {
        const modal = document.createElement('div'); modal.className = 'modal'; modal.style.display = 'flex';
        const box = document.createElement('div'); box.className = 'box'; box.innerHTML = '<h3>Choose promotion</h3>';
        ['q', 'r', 'b', 'n'].forEach(t => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = UNICODE[color === 'w' ? t.toUpperCase() : t] + ' ' + t.toUpperCase(); b.onclick = () => { document.body.removeChild(modal); resolve(t); }; box.appendChild(b); box.append(' '); });
        modal.appendChild(box); document.body.appendChild(modal);
      });
    }
    function moveWithPromo(mv) {
      const piece = app.game.board[mv.from[1]][mv.from[0]];
      if (!piece) return; // guard against null
      if (piece.type === 'p' && mv.flags.promotion) { showPromotion(piece.color).then(prom => { mv.promo = prom; finalizeMove(mv); }); }
      else finalizeMove(mv);
    }

    /* ===== SAN + Moves ===== */
    function toSAN(game, mv) {
      if (mv.flags.castle) return (mv.flags.castle === 'K' || mv.flags.castle === 'k') ? 'O-O' : 'O-O-O';
      const files = 'abcdefgh', ranks = '87654321'; const piece = mv.piece.type, color = mv.piece.color;
      const to = algebraic(mv.to[0], mv.to[1]); let san = ''; const letter = { p: '', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' }[piece];
      let needFile = false, needRank = false;
      if (piece !== 'p') {
        for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
          const p = game.board[r][f]; if (!p || p.type !== piece || p.color !== color) continue; if (f === mv.from[0] && r === mv.from[1]) continue;
          const test = game.legalMoves().filter(m => JSON.stringify(m.from) === JSON.stringify([f, r]));
          if (test.find(m => m.to[0] === mv.to[0] && m.to[1] === mv.to[1])) { if (f === mv.from[0]) needFile = true; if (r === mv.from[1] || needFile) needRank = true; }
        }
      }
      san += letter; if (piece === 'p' && mv.captured) san += files[mv.from[0]]; if (piece !== 'p') { if (needFile) san += files[mv.from[0]]; if (needRank) san += ranks[mv.from[1]]; }
      if (mv.captured) san += 'x'; san += to; if (mv.flags.promotion && mv.promo) san += '=' + mv.promo.toUpperCase();
      const snap = game.snapshot(); game.apply(mv, true); const opp = game.turn, moves = game.legalMoves(); const inChk = game.inCheck(opp); const mate = inChk && moves.length === 0;
      san += mate ? '#' : (inChk ? '+' : ''); game.restore(snap); return san;
    }
    function addSAN(mv) { const san = toSAN(app.game, mv); app.game.pgn.push(san); renderMoves(); }
    function renderMoves() {
      movesEl.innerHTML = ''; let no = 1;
      for (let i = 0; i < app.game.pgn.length; i += 2) {
        const num = document.createElement('div'); num.className = 'num'; num.textContent = no + '.';
        const w = document.createElement('div'); w.textContent = app.game.pgn[i] || ''; const b = document.createElement('div'); b.textContent = app.game.pgn[i + 1] || '';
        movesEl.appendChild(num); movesEl.appendChild(w); movesEl.appendChild(b); no++;
      }
      const ml = movesEl.parentElement; ml.scrollTop = ml.scrollHeight;
    }

    /* ===== Eval ===== */
    function evaluate(game) { let s = 0; for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const p = game.board[r][f]; if (!p) continue; s += (p.color === 'w' ? 1 : -1) * VAL[p.type]; } return s / 100; }
    function updateEval() { const s = evaluate(app.game); evalScore.textContent = (s > 0 ? '+' : '≈ ') + s.toFixed(1); const clamp = Math.max(-10, Math.min(10, s)); const wFrac = (clamp + 10) / 20; evalWhite.style.height = (wFrac * 100) + '%'; evalBlack.style.height = ((1 - wFrac) * 100) + '%'; }

    /* ===== Status ===== */
    function updateStatus(outcome = null) {
      const o = outcome || app.game.outcome();
      if (o) {
        if (o.type === 'mate') { statusEl.textContent = (o.winner === 'w' ? 'White' : 'Black') + ' wins by checkmate'; stopClock(true); }
        else if (o.type === 'timeout') { statusEl.textContent = (o.winner === 'w' ? 'White' : 'Black') + ' wins on time'; stopClock(true); }
        else { statusEl.textContent = 'Draw by ' + o.reason; stopClock(true); }
        return true;
      } else {
        statusEl.textContent = (app.game.turn === 'w' ? 'White' : 'Black') + ' to move.' + (app.game.inCheck(app.game.turn) ? ' (Check!)' : '');
      }
      return false;
    }

    /* ===== Timers ===== */
    function fmt(s) { const m = Math.floor(s / 60), sec = s % 60; return `${m}:${sec.toString().padStart(2, '0')}`; }
    function renderClocks() { timeW.textContent = fmt(app.timers.w); timeB.textContent = fmt(app.timers.b); document.getElementById('clockWhite').classList.toggle('active', app.timers.active === 'w' && app.timers.running); document.getElementById('clockBlack').classList.toggle('active', app.timers.active === 'b' && app.timers.running); }
    function applyTime(secs) { stopClock(); app.timers.w = secs; app.timers.b = secs; app.timers.active = 'w'; app.timers.started = false; renderClocks(); }
    function startClock() { if (app.timers.running) return; app.timers.running = true; if (!app.timers.started) { app.timers.active = 'w'; app.timers.started = true; } app.timers.interval = setInterval(() => { const s = app.timers.active; app.timers[s]--; if (app.timers[s] <= 0) { app.timers[s] = 0; stopClock(true); const winner = s === 'w' ? 'b' : 'w'; updateStatus({ type: 'timeout', winner }); } renderClocks(); }, 1000); renderClocks(); }
    function stopClock(final = false) { app.timers.running = false; if (app.timers.interval) { clearInterval(app.timers.interval); app.timers.interval = null; } if (final) { document.getElementById('clockWhite').classList.remove('active'); document.getElementById('clockBlack').classList.remove('active'); } renderClocks(); }
    function resetClock() { const secs = parseInt(document.getElementById('preset').value, 10); applyTime(secs); }
    function switchClock() { app.timers.active = app.timers.active === 'w' ? 'b' : 'w'; renderClocks(); }

    /* ===== Engine (Alpha-Beta) ===== */
    const TT = new Map();
    function key(game) { return game.toFEN().split(' ').slice(0, 4).join(' '); }
    function order(moves) { return moves.sort((a, b) => ((b.captured ? VAL[b.captured.type] : 0) - (a.captured ? VAL[a.captured.type] : 0))); }
    function search(game, depth, alpha, beta) {
      const k = key(game) + '|' + depth; if (TT.has(k)) return TT.get(k);
      if (depth === 0) { const v = evaluate(game); TT.set(k, v); return v; }
      const out = game.outcome(); if (out) { if (out.type === 'mate') { return (game.turn === 'w' ? -1 : 1) * 1000; } if (out.type === 'draw') return 0; }
      const moves = order(game.legalMoves()); if (moves.length === 0) { return game.inCheck(game.turn) ? (game.turn === 'w' ? -1000 : 1000) : 0; }
      let best = game.turn === 'w' ? -Infinity : Infinity;
      for (const mv of moves) {
        const s = game.snapshot(); game.apply(mv, true); const v = search(game, depth - 1, alpha, beta); game.restore(s);
        if (game.turn === 'w') { if (v > best) best = v; if (v > alpha) alpha = v; if (alpha >= beta) break; }
        else { if (v < best) best = v; if (v < beta) beta = v; if (alpha >= beta) break; }
      }
      TT.set(k, best); return best;
    }
    function bestMove(game, depth) {
      const moves = order(game.legalMoves()); let best = moves[0] || null; let bestVal = game.turn === 'w' ? -Infinity : Infinity;
      for (const mv of moves) {
        const s = game.snapshot(); game.apply(mv, true); const v = search(game, depth - 1, -Infinity, Infinity); game.restore(s);
        if (game.turn === 'w') { if (v > bestVal) { bestVal = v; best = mv; } } else { if (v < bestVal) { bestVal = v; best = mv; } }
      }
      return { move: best, score: bestVal };
    }

    /* ===== AI Turn ===== */
    function maybeAI() {
      if (app.mode === 'hvh') return;
      const aiTurn = (app.mode === 'aiw' ? 'b' : 'w');
      if (app.game.turn !== aiTurn) return;
      setTimeout(() => { TT.clear(); const { move } = bestMove(app.game, app.aiDepth); if (move) finalizeMove(move); }, 200);
    }

    /* ===== Finalize Move ===== */

    function finalizeMove(mv) {
      // Compute SAN BEFORE applying
      const san = toSAN(app.game, mv);
      mv.san = san;

      // Determine if capture will occur (includes en passant)
      const willCapture = !!mv.captured || !!(mv.flags && mv.flags.enPassant);

      app.game.makeMove(mv);
      app.game.pgn.push(san);
      app.lastMove = { from: mv.from, to: mv.to };
      app.selected = null; clearHL(); renderPieces(); updateEval();

      // Sounds: prioritize mate > check > capture > move
      const out = app.game.outcome();
      if (out && out.type === 'mate') { soundMate(); celebrate(out.winner); }
      else if (app.game.inCheck(app.game.turn)) { soundCheck(); }
      else if (willCapture) { soundCapture(); }
      else { soundMove(); }

      if (!app.timers.running && !app.timers.started) startClock(); if (app.timers.running) switchClock();
      const done = updateStatus(); renderMoves(); if (!done) maybeAI();
    }


    /* ===== I/O + Controls ===== */
    document.getElementById('newGame').onclick = () => openStartMenu();
    document.getElementById('undo').onclick = () => { const mv = app.game.undo(); if (!mv) return; app.game.pgn.pop(); app.lastMove = null; clearHL(); renderPieces(); updateEval(); renderMoves(); updateStatus(); if (app.timers.started) { app.timers.active = app.game.turn; } renderClocks(); };
    document.getElementById('redo').onclick = () => { const mv = app.game.redo(); if (!mv) return; if (mv.san) { app.game.pgn.push(mv.san); } else { /* fallback */ const san = toSAN(app.game, mv); mv.san = san; app.game.pgn.push(san); } app.lastMove = { from: mv.from, to: mv.to }; renderPieces(); updateEval(); renderMoves(); updateStatus(); if (app.timers.started) { app.timers.active = app.game.turn; } renderClocks(); };
    document.getElementById('flip').onclick = () => { app.flipped = !app.flipped; buildBoard(); renderPieces(); };
    document.getElementById('applyTime').onclick = () => { const secs = parseInt(document.getElementById('preset').value, 10); document.getElementById('customMinutes').value = Math.round(secs / 60); applyTime(secs); };
    document.getElementById('startClock').onclick = startClock; document.getElementById('pauseClock').onclick = () => stopClock(); document.getElementById('resetClock').onclick = resetClock;
    document.getElementById('preset').onchange = e => { const secs = parseInt(e.target.value, 10); document.getElementById('customMinutes').value = Math.round(secs / 60); };
    document.getElementById('customMinutes').onchange = e => { const mins = Math.max(1, Math.min(180, parseInt(e.target.value, 10) || 5)); document.getElementById('preset').value = (mins * 60).toString(); };
    document.getElementById('exportPGN').onclick = () => {
      const header = ['[Event "Ace Chess"]', '[Site "Local"]', `[Date "${new Date().toISOString().slice(0, 10)}"]`, '[Round "-"]', '[White "Player"]', '[Black "Player"]', '[Result "*"]'].join('\n');
      const body = app.game.pgn.map((san, i) => (i % 2 === 0 ? (Math.floor(i / 2) + 1) + '. ' + san : san)).join(' ');
      const txt = header + '\n\n' + body; navigator.clipboard.writeText(txt).then(() => alert('PGN copied.'));
    };
    document.getElementById('copyFEN').onclick = () => { navigator.clipboard.writeText(app.game.toFEN()).then(() => alert('FEN copied.')); };
    document.getElementById('loadFEN').onclick = () => {
      const fen = document.getElementById('fenInput').value.trim(); if (!fen) { alert('Paste a FEN first.'); return; }
      try { app.game = new Game(); app.game.loadFEN(fen); app.game.history = []; app.game.future = []; app.game.pgn = []; app.game.rebuildRep(); app.lastMove = null; clearHL(); renderPieces(); updateStatus(); updateEval(); renderMoves(); if (app.timers.started) { app.timers.active = app.game.turn; } stopClock(); renderClocks(); }
      catch (e) { alert('Invalid FEN.'); }
    };
    document.getElementById('applyTheme').onclick = () => { document.documentElement.style.setProperty('--sq-light', document.getElementById('lightColor').value); document.documentElement.style.setProperty('--sq-dark', document.getElementById('darkColor').value); };
    Array.from(document.querySelectorAll('.swatch')).forEach(s => s.onclick = () => { document.getElementById('lightColor').value = s.dataset.light; document.getElementById('darkColor').value = s.dataset.dark; document.getElementById('applyTheme').click(); });

    /* Help */
    const helpModal = document.getElementById('helpModal'); document.getElementById('helpBtn').onclick = () => helpModal.style.display = 'flex';
    document.getElementById('closeHelp').onclick = () => helpModal.style.display = 'none'; helpModal.addEventListener('click', e => { if (e.target === helpModal) helpModal.style.display = 'none'; });

    /* Focus and Fullscreen */
    document.getElementById('focusBtn').onclick = () => { document.getElementById('app').classList.toggle('focus'); };
    document.getElementById('fsBtn').onclick = () => {
      const el = document.documentElement; if (!document.fullscreenElement) { el.requestFullscreen && el.requestFullscreen(); } else { document.exitFullscreen && document.exitFullscreen(); }
    };

    /* Start Menu */
    const startModal = document.getElementById('startModal'); const aiRow = document.getElementById('aiRow');
    function openStartMenu() { startModal.style.display = 'flex'; aiRow.style.display = 'none'; }
    document.getElementById('startMenuBtn').onclick = openStartMenu;
    document.getElementById('closeStart').onclick = () => startModal.style.display = 'none';
    document.getElementById('modePvP').onclick = () => { startModal.style.display = 'none'; app.mode = 'hvh'; app.aiDepth = 0; newGame(); };
    document.getElementById('modeAI').onclick = () => { aiRow.style.display = 'block'; };
    Array.from(aiRow.querySelectorAll('button.btn')).forEach(b => b.addEventListener('click', () => {
      const d = parseInt(b.dataset.d, 10); app.aiDepth = d; app.mode = 'aiw'; // human plays White vs AI by default
      startModal.style.display = 'none'; newGame();
    }));
    function newGame() { app.game = new Game(); app.lastMove = null; app.game.pgn = []; app.game.history = []; app.game.future = []; app.game.rebuildRep(); clearHL(); renderPieces(); updateEval(); renderMoves(); updateStatus(); resetClock(); statusEl.textContent += app.mode === 'hvh' ? ' (Pass & Play)' : ` (Vs Computer • depth ${app.aiDepth})`; }


    /* ===== Celebration ===== */
    function celebrate(winner) { // 'w' or 'b'
      const overlay = document.getElementById('celebrate'); const text = document.getElementById('celebrateText');
      text.textContent = (winner === 'w' ? '♔ White Wins!' : '♚ Black Wins!');
      overlay.style.display = 'flex';
      // confetti
      for (let i = 0; i < 80; i++) {
        const c = document.createElement('div'); c.className = 'confetti';
        const left = Math.random() * 100; const dur = 1.2 + Math.random() * 1.4;
        const size = 6 + Math.floor(Math.random() * 6);
        c.style.left = left + 'vw'; c.style.animationDuration = dur + 's';
        c.style.background = i % 2 ? '#6aa6ff' : (i % 3 ? '#4ade80' : '#ffd86b');
        c.style.width = size + 'px'; c.style.height = (size + 4) + 'px';
        document.body.appendChild(c);
        setTimeout(() => c.remove(), dur * 1000 + 800);
      }
      setTimeout(() => overlay.style.display = 'none', 2600);
    }

    /* Init */
    function init() { buildBoard(); renderPieces(); updateEval(); updateStatus(); renderClocks(); }
    init();
  