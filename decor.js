/*
 * Drawings on the home page.
 *
 * Everyone sees the layout saved in decorations.json.
 * Open /?edit to arrange drawings: drag from the tray, move, resize,
 * rotate, layer. Edits are kept in this browser (localStorage) until they are
 * written back to decorations.json.
 *
 * Each item: { id, src, x, y, w, r, z }
 *   x, y = centre, in % of viewport width / height
 *   w    = width, in % of viewport width
 *   r    = rotation in degrees
 *   z    = layer (below 2 = behind the name, 3+ = in front)
 */
(() => {
  const EDIT = new URLSearchParams(location.search).has('edit');
  // which page: home (one screen, y in vh) or a scrolling page (y in % of the page)
  const PAGE = document.body.dataset.decor || 'home';
  const HOME = PAGE === 'home';
  const KEY = HOME ? 'home-decor-layout' : 'decor-layout-' + PAGE;
  const FILE = HOME ? 'decorations.json' : 'decorations-' + PAGE + '.json';

  const themeKey = 'paper-theme';
  const themeButton = document.createElement('button');
  themeButton.type = 'button';
  themeButton.className = 'paper-theme-toggle';
  themeButton.setAttribute('aria-label', 'Dark mode');
  themeButton.title = 'Toggle dark mode';
  themeButton.hidden = EDIT;

  function applyTheme(theme, animate = false) {
    const dark = theme === 'dark';
    if (animate) document.documentElement.classList.add('paper-theme-transition');
    document.documentElement.dataset.paperTheme = dark ? 'dark' : 'light';
    themeButton.setAttribute('aria-pressed', String(dark));
  }

  applyTheme(localStorage.getItem(themeKey));
  themeButton.addEventListener('click', () => {
    const theme = themeButton.getAttribute('aria-pressed') === 'true' ? 'light' : 'dark';
    localStorage.setItem(themeKey, theme);
    applyTheme(theme, true);
  });
  window.addEventListener('storage', (event) => {
    if (event.key === themeKey) applyTheme(event.newValue, true);
  });
  document.body.appendChild(themeButton);

  const layer = document.createElement('div');
  layer.className = 'decor-layer';
  const drawingArea = document.querySelector('.personal-drawings');
  (drawingArea || document.body).prepend(layer);

  let items = [];
  let selected = null;
  const history = [];
  const departedBirds = new Set();

  const vw = () => window.innerWidth / 100;
  const vh = () => window.innerHeight / 100;
  // px per y-unit: viewport % on home, drawing layer % elsewhere
  const yu = () => (HOME ? window.innerHeight : layer.offsetHeight) / 100;
  const layerY = (clientY) => clientY - layer.getBoundingClientRect().top;
  const round = (n) => Math.round(n * 100) / 100;
  const byId = (id) => items.find((it) => it.id === id);
  const newId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  async function load() {
    let data = null;
    if (EDIT) {
      try { data = JSON.parse(localStorage.getItem(KEY)); } catch (e) { data = null; }
    }
    if (!data) {
      try { data = await (await fetch(FILE, { cache: 'no-store' })).json(); }
      catch (e) { data = []; }
    }
    items = Array.isArray(data) ? data : [];
    render();
  }

  function render() {
    layer.innerHTML = '';
    items.forEach((it) => {
      if (!departedBirds.has(it.id)) layer.appendChild(build(it));
    });
    if (selected && !byId(selected)) selected = null;
    markSelected();
  }

  function build(it) {
    const el = document.createElement('div');
    el.className = 'decor';
    el.dataset.id = it.id;
    const img = document.createElement('img');
    img.src = it.src;
    img.alt = '';
    img.draggable = false;
    const kind = kindOf(it.src);
    if (kind) {
      el.dataset.kind = kind;
    }
    // The shoreline tiles rise and fall together.
    if (kind && kind !== 'water') {
      // stagger each drawing so nothing moves in sync
      let h = 0;
      for (const c of it.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      img.style.animationDelay = `-${(h % 9000) / 1000}s, -${(h % 700) / 1000}s`;
      el.style.setProperty('--speed', 0.85 + (h % 30) / 100);
    }
    if (kind === 'superman') {
      // fly the full width of the screen at the height he was placed
      const gx = (geo(it) || it).x;
      el.style.setProperty('--from', -(gx + 12) + 'vw');
      el.style.setProperty('--to', (100 - gx + 12) + 'vw');
      img.style.animationDelay = '9s';   // first fly-by a little after load
    }
    if (kind === 'stick') {
      // walker carries the figure and its speech bubble along the grass;
      // the img flips and waves, the bubble stays readable
      const walker = document.createElement('div');
      walker.className = 'walker';
      const bubble = document.createElement('span');
      bubble.className = 'hi-text';
      bubble.textContent = 'hi!';
      walker.append(bubble, img);
      el.appendChild(walker);
      // walk toward the middle of the screen, never off the edge
      el.style.setProperty('--walk', ((geo(it) || it).x > 50 ? -1 : 1) * 22 + 'vw');
      walker.style.animationDelay = img.style.animationDelay.split(',')[0];
      img.style.animationDelay = walker.style.animationDelay;
      // click: stop, wave and say hi, then carry on walking
      if (!EDIT) {
        el.addEventListener('click', () => {
          clearTimeout(el._greet);
          el.classList.add('greeting');
          el._greet = setTimeout(() => el.classList.remove('greeting'), 2200);
        });
      }
    } else if (!EDIT && ['star', 'bird', 'crab', 'fish-school', 'tropical-fish'].includes(kind)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'decor-button';
      const labels = { bird: 'Send bird flying', star: 'Spin star', crab: 'Make crab dash' };
      const fish = kind === 'fish-school' || kind === 'tropical-fish';
      button.setAttribute('aria-label', fish ? 'Send fish swimming away' : labels[kind]);
      button.appendChild(img);
      let spin;
      let dashTimer;
      button.addEventListener('click', () => {
        if (kind === 'bird') {
          departedBirds.add(it.id);
          button.disabled = true;
          flyAway(el);
          return;
        }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        if (fish) {
          scatterFish(el, img, button, kind);
          return;
        }
        if (kind === 'crab') {
          const walk = el.getAnimations().find((animation) => animation.animationName === 'crab-scuttle');
          if (!walk) return;
          const { duration, progress, currentIteration } = walk.effect.getComputedTiming();
          const frames = walk.effect.getKeyframes();
          const pauseEnd = frames.find((frame, i) => {
            const previous = frames[i - 1];
            return previous && frame.translate === previous.translate &&
              frame.offset - previous.offset > 0.02 && progress >= previous.offset && progress < frame.offset;
          });
          if (pauseEnd) walk.currentTime = (currentIteration + pauseEnd.offset + 0.0002) * duration;

          const stride = img.getAnimations().find((animation) => animation.animationName === 'crab-bounce');
          const setSpeed = (speed) => {
            walk.updatePlaybackRate(speed);
            stride?.updatePlaybackRate(speed);
          };
          setSpeed(3.5);
          clearTimeout(dashTimer);
          dashTimer = setTimeout(() => setSpeed(1), 1300);
          return;
        }
        spin?.cancel();
        spin = img.animate({ rotate: ['0turn', '1turn'] }, {
          duration: 600,
          easing: 'ease-out',
        });
      });
      el.appendChild(button);
    } else {
      el.appendChild(img);
    }
    if (EDIT) {
      const rs = document.createElement('span'); rs.className = 'handle resize';
      const rt = document.createElement('span'); rt.className = 'handle rotate';
      el.append(rs, rt);
    }
    place(el, it);
    return el;
  }

  function flyAway(el) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.remove();
      return;
    }
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2 < window.innerWidth / 2
      ? -rect.right - 32
      : window.innerWidth - rect.left + 32;
    const flight = el.animate([
      { translate: '0 0' },
      { translate: `${x}px -100px` },
    ], { duration: 750, easing: 'ease-in', fill: 'forwards' });
    flight.addEventListener('finish', () => el.remove(), { once: true });
  }

  function scatterFish(el, img, button, kind) {
    const tropical = kind === 'tropical-fish';
    const [course] = (tropical ? el : img).getAnimations();
    if (!course || button.disabled) return;

    const rect = img.getBoundingClientRect();
    const { progress, duration, currentIteration } = course.effect.getComputedTiming();
    const east = tropical ? progress < 0.47 : rect.left + rect.width / 2 >= innerWidth / 2;
    const x = east ? innerWidth - rect.left + 24 : -rect.right - 24;
    const edge = `${x}px -12px`;
    const frames = tropical
      ? [{ translate: '0 0' }, { translate: edge }]
      : [{ translate: '0 0' }, { translate: edge, offset: 0.26 }, { translate: edge, offset: 0.54 }, { translate: '0 0' }];

    button.disabled = true;
    course.pause();
    const escape = el.animate(frames, {
      duration: tropical ? 400 + Math.min(350, Math.abs(x) * 0.18) : 2600,
      easing: 'ease-in-out',
      fill: 'forwards',
    });
    escape.addEventListener('finish', () => {
      if (tropical) course.currentTime = course.effect.getTiming().delay + (currentIteration + (east ? 0.5 : 1)) * duration;
      escape.cancel();
      course.play();
      button.disabled = false;
    }, { once: true });
  }

  // which animation a drawing gets, by file
  function kindOf(src) {
    if (PAGE === 'personal') {
      if (/reef\/07\.png$/.test(src)) return 'crab';
      if (/reef\/(14|15|23)\.png$/.test(src)) return 'tropical-fish';
      if (/reef\/17\.png$/.test(src)) return 'jellyfish';
      if (/reef\/(18|19|20|21)\.png$/.test(src)) return 'reef-wave';
      if (/reef\/22\.png$/.test(src)) return 'fish-school';
      if (/reef\/(2[4-9]|3[0-6])\.png$/.test(src)) return 'seaweed';
    }
    if (PAGE === 'work') {
      if (/space\/15\.png$/.test(src)) return 'asteroid';
      if (/space\/20\.png$/.test(src)) return 'space-crossing';
      if (/space\/(03|07|08|09|10|11|16|17)\.png$/.test(src)) return 'star';
      if (/space\/(04|05|12|19)\.png$/.test(src)) return 'planet';
      if (/space\/(21|22)\.png$/.test(src)) return 'horizon';
      if (/space\/(02|13|14)\.png$/.test(src)) return 'space-rock';
      if (/space\/18\.png$/.test(src)) return 'rocket';
      if (/space\/201\.png$/.test(src)) return 'ufo';
    }
    if (PAGE === 'projects') {
      if (/misc\/201\.png$/.test(src)) return 'water';
      if (/misc\/301\.png$/.test(src)) return 'ship';
      if (/misc\/101\.png$/.test(src)) return 'island';
      if (/misc\/01\.png$|jungle\/(08|09|10)\.png$/.test(src)) return 'bird';
    }
    if (/desert\/0[56]\.png$|garden\/balloon\.png$/.test(src)) return 'balloon';
    if (/flower-/.test(src)) return 'flower';
    if (/butterfly-/.test(src)) return 'butterfly';
    if (/board\/09\.png$/.test(src)) return 'stick';
    if (/city\/04\.png$/.test(src)) return 'superman';
    return '';
  }

  /* Phones (portrait screens) use each drawing's "m" layout when it has one.
     m.yb pins a drawing to the bottom: its centre sits yb vw above the
     bottom edge, so ground drawings always stand on the grass.
     m: null hides a drawing on phones. */
  const phone = window.matchMedia('(max-aspect-ratio: 1/1)');
  function geo(it, forEdit) {
    if (!phone.matches) return it;
    if (it.m === undefined || (forEdit && !it.m)) {
      // scrolling pages have no side margins on phones: hide desktop-only drawings
      if (!forEdit) return HOME ? it : null;
      it.m = { x: it.x, y: it.y, w: it.w, r: it.r || 0 };
    }
    return it.m;
  }

  function place(el, it) {
    const g = geo(it);
    if (!g) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.left = g.x + 'vw';
    el.style.top = g.yb != null ? `calc(100vh - ${g.yb}vw)` : g.y + (HOME ? 'vh' : '%');
    el.style.width = g.w + 'vw';
    const z = it.z ?? 1;
    const kind = el.dataset.kind;
    if (kind === 'crab') {
      const highest = Math.max(100, ...items.filter((item) => !item.src.endsWith('/reef/07.png')).map((item) => item.z ?? 1));
      el.style.zIndex = Math.max(z, highest + 1);
    } else {
      el.style.zIndex = el.querySelector('.decor-button') ? Math.max(3, z) : z;
    }
    el.classList.toggle('flipped', Boolean(it.flip));
    el.style.transform = `translate(-50%, -50%) rotate(${g.r || 0}deg) scaleX(${it.flip ? -1 : 1})`;
    if (!EDIT && kind === 'fish-school') setFishRoute(el, g);
    if (!EDIT && kind === 'crab') setCrabRoute(el, g);
    if (!EDIT && kind === 'tropical-fish') setTropicalRoute(el, it, g);
  }

  function setTropicalRoute(el, it, g) {
    const pageHeight = document.body.offsetHeight;
    const layerTop = layer.getBoundingClientRect().top + scrollY;
    const lane = (layerTop + g.y * yu()) / pageHeight;
    const points = [lane, lane + 0.18, lane + 0.32, lane + 0.46, lane - 0.12, lane - 0.24];
    points.forEach((point, i) => {
      // Turn routes back toward the page whenever they approach its top or bottom.
      const y = Math.max(0.06, Math.min(point, 1.82 - point, 0.94));
      el.style.setProperty(`--tropical-y${i}`, `${y * pageHeight - layerTop}px`);
    });
    const facesLeft = it.src.endsWith('/reef/23.png');
    el.style.setProperty('--tropical-east', facesLeft ? '-1' : '1');
    el.style.setProperty('--tropical-west', facesLeft ? '1' : '-1');
    el.style.setProperty('--tropical-delay', `${-g.x * 0.34}s`);
  }

  function setCrabRoute(el, g) {
    const landmark = (file) => {
      const item = items.find((it) => it.src.endsWith(`/reef/${file}.png`));
      return item && (geo(item) || item);
    };
    const starfish = landmark('13');
    const coral = landmark('08');
    const starX = starfish?.x ?? 18;
    const coralX = coral?.x ?? 75;
    el.style.setProperty('--crab-start', `${Math.max(g.w / 2 + 1, starX - g.w * 1.25) - g.x}vw`);
    el.style.setProperty('--crab-star-x', `${starX - g.x}vw`);
    el.style.setProperty('--crab-star-y', `${((starfish?.y ?? g.y) - 9 - g.y) * yu()}px`);
    el.style.setProperty('--crab-coral-x', `${coralX - g.w / 2 - g.x}vw`);
    el.style.setProperty('--crab-coral-y', `${((coral?.y ?? g.y) + 19 - g.y) * yu()}px`);
  }

  function setFishRoute(el, g) {
    const sheet = document.querySelector('.sheet');
    const gutter = sheet.getBoundingClientRect().left + parseFloat(getComputedStyle(sheet).paddingLeft);
    const half = g.w * vw() / 2 + 8;
    const x = g.x * vw();
    const left = g.x < 50 ? half : innerWidth - gutter + half;
    const right = g.x < 50 ? gutter - half : innerWidth - half;
    const min = right > left ? Math.min(right, Math.max(left, x - 74)) : x;
    const max = right > left ? Math.min(right, Math.max(left, x + 74)) : x;
    const y = layer.getBoundingClientRect().top + scrollY + g.y * yu();
    const up = Math.min(110, Math.max(0, y - half));
    const down = Math.min(160, Math.max(0, document.body.offsetHeight - y - half));
    const direction = el.classList.contains('flipped') ? -1 : 1;
    el.style.setProperty('--swim-left', `${(min - x) * direction}px`);
    el.style.setProperty('--swim-right', `${(max - x) * direction}px`);
    el.style.setProperty('--swim-up', `${-up}px`);
    el.style.setProperty('--swim-down', `${down}px`);
  }

  function elFor(id) { return layer.querySelector(`.decor[data-id="${id}"]`); }
  function update(it) { const el = elFor(it.id); if (el) place(el, it); }

  load();
  phone.addEventListener('change', () => render());
  if (PAGE === 'personal' && !EDIT) {
    window.addEventListener('resize', () => {
      layer.querySelectorAll('[data-kind="fish-school"], [data-kind="crab"], [data-kind="tropical-fish"]')
        .forEach((el) => place(el, byId(el.dataset.id)));
    });
  }
  if (HOME && !EDIT) {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    window.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch' || reducedMotion.matches) return;
      for (const el of layer.querySelectorAll('.decor[data-kind="butterfly"]')) {
        const [flight] = el.getAnimations();
        if (flight && flight.currentTime < 850) continue;
        const rect = el.querySelector('img').getBoundingClientRect();
        const dx = rect.left + rect.width / 2 - event.clientX;
        const dy = rect.top + rect.height / 2 - event.clientY;
        const distance = Math.hypot(dx, dy);
        if (distance > 115) continue;

        const [currentX = 0, currentY = 0] = flight
          ? getComputedStyle(el).translate.split(' ').map(parseFloat)
          : [];
        const push = 110 - distance * 0.3;
        const targetX = currentX + (distance ? dx / distance * push : 0);
        const targetY = currentY + (distance ? dy / distance * push : -push);
        const limit = Math.min(1, 220 / Math.hypot(targetX, targetY));
        const start = `${currentX}px ${currentY}px`;
        const end = `${targetX * limit}px ${targetY * limit}px`;

        flight?.cancel();
        el.animate([
          { translate: start, offset: 0 },
          { translate: start, offset: 120 / 4200, easing: 'ease-in-out' },
          { translate: end, offset: 360 / 4200 },
          { translate: end, offset: 850 / 4200, easing: 'ease-in-out' },
          { translate: '0px 0px', offset: 1 },
        ], { duration: 4200 });
      }
    });
  }
  if (!EDIT) return;

  /* ---------------- edit mode ---------------- */
  document.body.classList.add('decor-editing');

  function snapshot() {
    history.push(JSON.stringify(items));
    if (history.length > 100) history.shift();
  }
  function save(msg) {
    localStorage.setItem(KEY, JSON.stringify(items));
    status(msg || `${items.length} drawing${items.length === 1 ? '' : 's'} - saved in this browser`);
  }
  function markSelected() {
    layer.querySelectorAll('.decor').forEach((el) =>
      el.classList.toggle('selected', el.dataset.id === selected));
  }

  // tray
  const tray = document.createElement('aside');
  tray.className = 'decor-tray';
  tray.innerHTML = `
    <header>
      <button class="collapse" title="Hide / show tray" aria-expanded="true">&#8250;</button>
      <strong title="Drag to move the drawing tray">Drawings</strong>
      <select class="set"></select>
    </header>
    <div class="controls">
      <div class="row">
        <button data-act="front" title="Bring to front (F)">Front</button>
        <button data-act="back" title="Send behind the name (B)">Behind</button>
        <button data-act="flip" title="Flip horizontally">Flip</button>
        <button data-act="dup" title="Duplicate (D)">Duplicate</button>
        <button data-act="del" title="Delete (Backspace)">Delete</button>
      </div>
      <div class="row">
        <button data-act="undo" title="Undo (Cmd/Ctrl+Z)">Undo</button>
        <button data-act="copy">Copy layout</button>
        <button data-act="revert" title="Throw away unsaved edits">Revert</button>
      </div>
      <div class="status"></div>
    </div>
    <div class="thumbs"></div>
    <div class="help">
      Click a drawing to add it or drag it onto the page. Drag the Drawings title to move this tray.
      Drag a drawing to move it, the corner to resize, or the top dot to rotate.
      <kbd>[</kbd> <kbd>]</kbd> rotate &middot; <kbd>-</kbd> <kbd>=</kbd> size &middot; arrows nudge.
      When you're happy, ask Claude to <b>save the layout</b>.
    </div>`;
  document.body.appendChild(tray);
  const status = (t) => { tray.querySelector('.status').textContent = t; };
  function positionTray(x, y) {
    tray.style.left = `${Math.max(0, Math.min(x, innerWidth - tray.offsetWidth))}px`;
    tray.style.top = `${Math.max(0, Math.min(y, innerHeight - tray.offsetHeight))}px`;
    tray.style.right = 'auto';
  }
  function keepTrayInView() {
    if (tray.style.left) positionTray(tray.offsetLeft, tray.offsetTop);
  }
  const collapse = tray.querySelector('.collapse');
  collapse.onclick = () => {
    collapse.setAttribute('aria-expanded', String(!tray.classList.toggle('collapsed')));
    keepTrayInView();
  };
  window.addEventListener('resize', keepTrayInView);

  const handle = tray.querySelector('header strong');
  let trayDrag;
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    handle.setPointerCapture(e.pointerId);
    trayDrag = { id: e.pointerId, x: e.clientX - tray.offsetLeft, y: e.clientY - tray.offsetTop };
  });
  handle.addEventListener('pointermove', (e) => {
    if (trayDrag?.id === e.pointerId) positionTray(e.clientX - trayDrag.x, e.clientY - trayDrag.y);
  });
  handle.addEventListener('lostpointercapture', () => { trayDrag = null; });

  const setSel = tray.querySelector('.set');
  const thumbs = tray.querySelector('.thumbs');
  let manifest = {};
  fetch('drawings.json').then((r) => r.json()).then((m) => {
    manifest = m;
    setSel.innerHTML = Object.keys(m).map((s) => `<option>${s}</option>`).join('');
    const last = localStorage.getItem(KEY + ':set');
    if (last && m[last]) setSel.value = last;
    showSet();
  });
  setSel.onchange = () => { localStorage.setItem(KEY + ':set', setSel.value); showSet(); };
  function showSet() {
    const s = setSel.value;
    thumbs.innerHTML = (manifest[s] || [])
      .map((f) => `<img src="drawings/${s}/${f}" title="${s}/${f}" draggable="false">`).join('');
  }

  // Click to place on the left, or drag directly to a position.
  thumbs.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('img');
    if (!t || e.button !== 0) return;
    e.preventDefault();
    snapshot();
    const ratioW = Math.min(18, (t.naturalWidth / 2) / vw()); // start at ~half natural size
    const w = round(Math.max(4, ratioW));
    drawingArea?.scrollIntoView({ block: 'end' });
    let x = Math.max(12, w / 2 + 2);
    const y = drawingArea ? 42 : round(layerY(innerHeight * 0.45) / yu());
    const trayRect = tray.getBoundingClientRect();
    const spawnY = layer.getBoundingClientRect().top + y * yu();
    if (spawnY > trayRect.top && spawnY < trayRect.bottom &&
        x * vw() + w * vw() / 2 > trayRect.left && x * vw() - w * vw() / 2 < trayRect.right) {
      x = Math.min(100 - w / 2, trayRect.right / vw() + w / 2 + 2);
    }
    const it = {
      id: newId(), src: t.getAttribute('src'),
      x: round(x), y, w, r: 0, z: 1,
    };
    if (phone.matches) it.m = { x: it.x, y: it.y, w: it.w, r: 0 };
    items.push(it);
    layer.appendChild(build(it));
    selected = it.id; markSelected();
    startMove(e, it, true);
  });

  // pointer interactions on placed drawings
  layer.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.decor');
    if (!el) { selected = null; markSelected(); return; }
    e.preventDefault();
    const it = byId(el.dataset.id);
    selected = it.id; markSelected();
    snapshot();
    if (e.target.classList.contains('resize')) startResize(e, it, el);
    else if (e.target.classList.contains('rotate')) startRotate(e, it, el);
    else startMove(e, it);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.decor') && !e.target.closest('.decor-tray')) { selected = null; markSelected(); }
  });

  function drag(onMove) {
    const move = (e) => onMove(e);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      save();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  // the layout being edited: desktop, or the phone layout on portrait screens
  function editGeo(it) {
    const g = geo(it, true);
    if (g.yb != null) { g.y = round((window.innerHeight - g.yb * vw()) / yu()); delete g.yb; }
    return g;
  }

  function startMove(e, it, fromTray = false) {
    const g = editGeo(it);
    const ox = fromTray ? 0 : e.clientX - g.x * vw();
    const oy = fromTray ? 0 : layerY(e.clientY) - g.y * yu();
    let moved = !fromTray;
    drag((m) => {
      if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 5) return;
      moved = true;
      g.x = round((m.clientX - ox) / vw());
      const y = round((layerY(m.clientY) - oy) / yu());
      g.y = drawingArea ? Math.min(100, y) : y;
      update(it);
    });
  }

  function centre(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function startResize(e, it, el) {
    const c = centre(el);
    const d0 = Math.hypot(e.clientX - c.x, e.clientY - c.y) || 1;
    const g = editGeo(it);
    const w0 = g.w;
    drag((m) => {
      const d = Math.hypot(m.clientX - c.x, m.clientY - c.y);
      g.w = round(Math.max(2, w0 * d / d0));
      update(it);
    });
  }

  function startRotate(e, it, el) {
    const c = centre(el);
    const a0 = Math.atan2(e.clientY - c.y, e.clientX - c.x);
    const g = editGeo(it);
    const r0 = g.r || 0;
    drag((m) => {
      const a = Math.atan2(m.clientY - c.y, m.clientX - c.x);
      let r = r0 + (a - a0) * 180 / Math.PI;
      if (m.shiftKey) r = Math.round(r / 15) * 15;
      g.r = round(r);
      update(it);
    });
  }

  // actions
  function act(name) {
    const it = selected && byId(selected);
    if (name === 'undo') {
      if (!history.length) return;
      items = JSON.parse(history.pop()); render(); save('Undone'); return;
    }
    if (name === 'copy') {
      navigator.clipboard.writeText(JSON.stringify(items, null, 1))
        .then(() => status('Layout copied to clipboard'), () => status('Could not copy'));
      return;
    }
    if (name === 'revert') {
      if (!confirm('Throw away unsaved edits and go back to the saved layout?')) return;
      localStorage.removeItem(KEY); selected = null; load(); status('Back to saved layout'); return;
    }
    if (!it) { status('Select a drawing first'); return; }
    snapshot();
    const zs = items.map((i) => i.z ?? 1);
    if (name === 'front') it.z = Math.max(3, ...zs) + 1;
    if (name === 'back') it.z = Math.min(1, ...zs.filter((z) => z < 2), 1);
    if (name === 'flip') it.flip = !it.flip;
    if (name === 'dup') {
      const copy = { ...it, id: newId(), x: round(it.x + 3), y: round(it.y + 3), m: it.m ? { ...it.m } : it.m };
      items.push(copy); selected = copy.id;
    }
    if (name === 'del') { items = items.filter((i) => i !== it); selected = null; }
    render(); save();
  }
  tray.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => act(b.dataset.act); });

  window.addEventListener('keydown', (e) => {
    if (e.target.closest('select, input, textarea')) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); act('undo'); return; }
    const it = selected && byId(selected);
    if (!it) return;
    const step = e.shiftKey ? 2 : 0.25;
    const g = editGeo(it);
    const keys = {
      Backspace: () => act('del'), Delete: () => act('del'),
      f: () => act('front'), b: () => act('back'), d: () => act('dup'),
      '[': () => { g.r = round((g.r || 0) - 5); }, ']': () => { g.r = round((g.r || 0) + 5); },
      '-': () => { g.w = round(Math.max(2, g.w * 0.92)); }, '=': () => { g.w = round(g.w * 1.08); },
      ArrowLeft: () => { g.x = round(g.x - step); }, ArrowRight: () => { g.x = round(g.x + step); },
      ArrowUp: () => { g.y = round(g.y - step); }, ArrowDown: () => { g.y = round(g.y + step); },
    };
    const fn = keys[e.key];
    if (!fn) return;
    e.preventDefault();
    if (!['Backspace', 'Delete', 'f', 'b', 'd'].includes(e.key)) { snapshot(); fn(); update(it); save(); }
    else fn();
  });

  status('Drag a drawing from the list onto the page');
})();

/* Sky strip: everything from the top of the page down to just above the name. */
(() => {
  const GAP = 16;
  function sizeSky() {
    const letters = document.querySelectorAll('.name img');
    if (!letters.length) return;
    let top = Infinity;
    letters.forEach((img) => {
      // ignore the wobble animation: measure the untransformed box
      top = Math.min(top, img.offsetTop + img.offsetParent.getBoundingClientRect().top + window.scrollY);
    });
    document.documentElement.style.setProperty('--sky-h', Math.max(60, top - GAP) + 'px');
  }
  window.addEventListener('resize', sizeSky);
  window.addEventListener('load', sizeSky);
  document.fonts && document.fonts.ready.then(sizeSky);
  sizeSky();
})();


/* Clouds: a new one drifts in every 10-15s, so the gaps stay even.
   Each cloud lives inside the sky strip (sizes are % of it). */
(() => {
  const sky = document.querySelector('.sky');
  if (!sky) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) return;
  const SRC = ['drawings/garden/cloud-1.png', 'drawings/garden/cloud-2.png'];
  const CROSS = 75;                 // seconds to cross the screen
  const rand = (a, b) => a + Math.random() * (b - a);
  let lastTop = -1;

  function startDrift(img, progress = 0) {
    const duration = CROSS * rand(0.9, 1.1);
    img.style.animationDuration = `${duration}s`;
    img.style.animationDelay = `${-progress * duration}s`;
    img.style.animationIterationCount = '1';
    img.addEventListener('animationend', () => img.remove(), { once: true });
    img.classList.add('drifting');
  }

  function spawn() {
    const img = document.createElement('img');
    img.className = 'cloud' + (Math.random() < 0.5 ? ' flip' : '');
    img.src = SRC[Math.floor(Math.random() * SRC.length)];
    img.alt = '';
    const h = rand(30, 46);
    let top;
    do { top = rand(0, 97 - h); } while (lastTop >= 0 && Math.abs(top - lastTop) < 18);
    lastTop = top;
    img.style.top = top + '%';
    img.style.height = h + '%';
    img.style.opacity = rand(0.75, 1).toFixed(2);
    startDrift(img);
    sky.insertBefore(img, sky.firstChild);
  }

  // Match the original positions from the HTML to the -25vw → 110vw flight.
  sky.querySelectorAll('.cloud').forEach((img) => {
    const x = parseFloat(img.style.getPropertyValue('--cloud-x'));
    startDrift(img, (x + 25) / 135);
  });

  /* Spawn by spacing, not by timer: a new cloud only enters once the newest
     one has drifted well in from the left edge. Browsers pause timers in
     background tabs and fire them all at once on return; this check means
     that can never launch a bunch of clouds together. */
  const MIN_GAP = 0.15;                       // of the screen width
  let gap = rand(0.13, 0.2);                  // spacing until the next cloud
  function entryClear() {
    const W = window.innerWidth;
    const clouds = sky.querySelectorAll('.cloud');
    if (clouds.length >= 7) return false;
    for (const c of clouds) {
      const r = c.getBoundingClientRect();
      if (r.left < W * Math.max(MIN_GAP, gap) - r.width) return false;
    }
    return true;
  }
  setInterval(() => {
    if (document.hidden || !entryClear()) return;
    spawn();
    gap = rand(0.13, 0.2);
  }, 1000);
})();
