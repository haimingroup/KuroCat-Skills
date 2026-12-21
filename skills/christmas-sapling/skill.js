(() => {
  const api = window.KuroSkill;
  const key = 'garden-v1';
  const pressesPerWater = 500;
  const stages = [
    { name: '小树苗', at: 0, sprite: 'seedling', height: 81 },
    { name: '小松树', at: 1, sprite: 'young', height: 114 },
    { name: '小圣诞树', at: 5, sprite: 'small', height: 165 },
    { name: '圣诞树', at: 15, sprite: 'mature', height: 213 },
  ];
  const ornaments = {
    bell: { name: '小铃铛' },
    red: { name: '红彩球' },
    blue: { name: '蓝彩球' },
    bow: { name: '蝴蝶结' },
    star: { name: '树顶星星', fixed: 'star' },
    lights: { name: '灯串', fixed: 'lights' },
  };
  const spriteSources = window.saplingSpriteSources;
  const sprites = {};
  const canvas = document.querySelector('#tree');
  const desktopTree = document.querySelector('#desktop-tree');
  const miniCanvas = document.querySelector('#mini-tree');
  const miniWater = document.querySelector('#mini-water');
  const closeButton = document.querySelector('#close-garden');
  let ctx = canvas.getContext('2d');
  let nativePanel = false;
  let desktopMode = false;
  const branchLayer = document.querySelector('#branches');
  const waterButton = document.querySelector('#water');
  const boxButton = document.querySelector('#box');
  const tray = document.querySelector('#tray');
  const message = document.querySelector('#message');
  let state;
  let selected;
  let editing;
  let pouring = false;
  let pending = Promise.resolve();
  let dockSignature;

  const stageIndex = () => state.watered >= 15 ? 3 : state.watered >= 5 ? 2 : state.watered >= 1 ? 1 : 0;
  const extraBranches = () => Math.max(0, Math.floor((state.watered - 15) / 10));
  const waterCount = () => Math.max(0, Math.floor(state.presses / pressesPerWater) + (state.waterGranted ?? 0) - state.watered);
  const availableGifts = () => extraBranches() - state.gifts.length;
  const say = text => { message.textContent = text; };

  function queue(action) {
    pending = pending.then(action).catch(() => say('暂时无法更新小树，稍后再试。'));
  }

  function inventory() {
    return [
      ...(state.watered >= 1 ? [['first-bell', 'bell']] : []),
      ...(state.watered >= 5 ? [['first-red', 'red'], ['first-blue', 'blue']] : []),
      ...(state.watered >= 15 ? [['first-star', 'star'], ['first-lights', 'lights']] : []),
      ...state.gifts.map((kind, index) => [`gift-${index}`, kind]),
    ].map(([id, kind]) => ({ id, kind, ...ornaments[kind] }));
  }

  function layout() {
    const stage = stageIndex();
    const places = stage === 0 ? [] : [{ id: 'front', x: 309, y: 184 }];
    if (stage >= 2) places.push({ id: 'left', x: 263, y: 190 }, { id: 'right', x: 353, y: 184 });
    if (stage >= 3) places.push(
      { id: 'middle-left', x: 280, y: 140 }, { id: 'middle-right', x: 337, y: 142 },
      { id: 'star', x: 308, y: 25 }, { id: 'lights', x: 309, y: 157 },
    );
    const branches = Array.from({ length: extraBranches() }, (_, index) => {
      const side = index % 2 === 0 ? -1 : 1;
      const row = Math.floor(index / 2);
      const spacing = Math.min(26, 117 / Math.ceil(extraBranches() / 2));
      const y = 215 - spacing * row;
      return { id: `branch-${index}`, x: 308 + side * (103 - (215 - y) * 0.32), y, side };
    });
    return { stage: stages[stage], branches, places: [...places, ...branches] };
  }

  async function loadSprites() {
    await Promise.all(Object.entries(spriteSources).map(async ([name, source]) => {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = source;
      });
      sprites[name] = image;
    }));
  }

  function drawSprite(name, center, bottom, height) {
    const image = sprites[name];
    const width = height * image.naturalWidth / image.naturalHeight;
    ctx.drawImage(image, center - width / 2, bottom - height, width, height);
  }

  function paint({ stage, branches, places }, items = inventory()) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.save();
    if (desktopMode) {
      ctx.translate(miniCanvas.width / 2, miniCanvas.height - 10);
      ctx.scale(0.86, 0.86);
      ctx.translate(-308, -275);
    } else {
      ctx.scale(canvas.width / 480, canvas.height / 304);
    }
    drawSprite('pot', 308, 276, 61);
    const bough = sprites.seedling;
    const foliageHeight = bough.naturalHeight * 0.76;
    for (const { x, y, side } of branches) {
      ctx.save();
      ctx.translate(x - side * 2, y);
      ctx.rotate(side * Math.PI / 3.5);
      ctx.drawImage(bough, 0, 0, bough.naturalWidth, foliageHeight, -18, -20, 36, 38);
      ctx.restore();
    }
    drawSprite(stage.sprite, 308, 235, stage.height);
    if (state.placed['first-lights']) drawSprite('lights', 308, 176, 45);
    for (const spot of places) {
      const item = items.find(each => state.placed[each.id] === spot.id);
      if (!item || item.kind === 'lights') continue;
      const height = item.kind === 'star' ? 31 : 25;
      drawSprite(item.kind, spot.x, spot.y + height / 2, height);
    }
    if (!desktopMode) drawSprite(pouring ? 'cat-pour' : 'cat-idle', pouring ? 171 : 147, 269, 125);
    if (pouring && !desktopMode) {
      ctx.beginPath();
      ctx.moveTo(242, 212);
      ctx.quadraticCurveTo(267, 209, 285, 231);
      ctx.setLineDash([3, 6]);
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#8cc7eb';
      ctx.stroke();
    }
    ctx.restore();
  }

  function button(text, label, action) {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = text;
    el.setAttribute('aria-label', label);
    el.addEventListener('click', action);
    return el;
  }

  function addOrnamentImage(el, kind) {
    const image = document.createElement('img');
    image.src = spriteSources[kind];
    image.alt = '';
    el.append(image);
  }

  function render() {
    const stage = stages[stageIndex()];
    const nextAt = stages[stageIndex() + 1]?.at ?? 25 + 10 * extraBranches();
    document.querySelector('#stage').textContent = stage.name;
    document.querySelector('#growth').textContent = `已浇 ${state.watered} 次 · 再浇 ${nextAt - state.watered} 次长新枝`;
    const water = waterCount();
    const remainder = pressesPerWater - state.presses % pressesPerWater;
    waterButton.textContent = water ? `浇水 · ${water}` : `再敲 ${remainder} 下攒一份水`;
    waterButton.disabled = !water || pouring;
    boxButton.textContent = availableGifts() ? `装饰盒 · ${availableGifts()} 件待选` : '装饰盒';
    boxButton.setAttribute('aria-expanded', String(!tray.hidden));

    const garden = layout();
    const items = inventory();
    const active = items.find(item => item.id === selected);
    paint(garden, items);
    branchLayer.replaceChildren();
    for (const spot of garden.places) {
      const hung = items.find(item => state.placed[item.id] === spot.id);
      if (!hung && (!active || active.fixed || spot.id === 'star' || spot.id === 'lights')) continue;
      const el = button('', hung ? `调整${hung.name}` : '挂在这根枝上', () => {
        if (!hung) return place(active.id, spot.id);
        tray.hidden = false;
        selected = undefined;
        editing = hung.id;
        render();
      });
      el.className = `branch${hung ? ' occupied' : ''}${spot.id === 'lights' ? ' light-string' : ''}`;
      el.style.left = `${100 * spot.x / 480}%`;
      el.style.top = `${100 * spot.y / 304}%`;
      if (hung) el.setAttribute('aria-pressed', String(editing === hung.id));
      branchLayer.append(el);
    }

    if (tray.hidden) return;
    const controls = [];
    const held = items.find(item => item.id === editing);
    if (held) {
      if (!held.fixed) controls.push(button('挪位置', `挪动${held.name}`, () => {
        selected = held.id;
        editing = undefined;
        say('点一根空枝，把它挪过去。');
        render();
      }));
      controls.push(button('取下', `取下${held.name}`, () => place(held.id)));
    }
    for (const item of items.filter(item => !state.placed[item.id])) {
      const el = button('', item.name, () => {
        if (item.fixed) return place(item.id, item.fixed);
        editing = undefined;
        selected = selected === item.id ? undefined : item.id;
        say(selected ? '点一根空枝，把装饰挂上。' : '');
        render();
      });
      el.className = 'ornament';
      addOrnamentImage(el, item.kind);
      el.title = item.name;
      el.setAttribute('aria-pressed', String(selected === item.id));
      controls.push(el);
    }
    if (availableGifts() > 0) {
      for (const kind of ['bell', 'red', 'bow']) {
        const item = ornaments[kind];
        const el = button('领取', `领取${item.name}`, () => queue(async () => {
          if (!availableGifts()) return;
          await save({ ...state, gifts: [...state.gifts, kind] });
          say(`${item.name}放进装饰盒了。`);
        }));
        el.className = 'ornament';
        addOrnamentImage(el, kind);
        controls.push(el);
      }
    }
    tray.replaceChildren(...(controls.length ? controls : [document.createTextNode('浇水长出新枝，就会收到装饰。')]));
  }

  function place(id, spot) {
    queue(async () => {
      const placed = { ...state.placed };
      if (spot && Object.values(placed).includes(spot)) return;
      if (spot) placed[id] = spot;
      else delete placed[id];
      selected = undefined;
      editing = undefined;
      await save({ ...state, placed });
      say(spot ? '挂好了。' : '已放回装饰盒。');
    });
  }

  async function save(next) {
    await api.storage.set(key, next);
    state = next;
    render();
    if (nativePanel) return;
    const value = `${['🪴', '🌲', '🌲', '🎄'][stageIndex()]} ${stageIndex() ? '小树' : '树苗'}`;
    const badge = waterCount() ? `💧 ${waterCount()}` : '';
    const signature = `${value}/${badge}`;
    if (signature !== dockSignature) {
      await api.dock.set({ value, badge, accent: 'lime', tooltip: '打开猫旁的小树' });
      dockSignature = signature;
    }
  }

  async function withCurrentPresses(saved, today) {
    if (!saved) return { day: today.date, lastTotal: today.totalKeys, presses: 0, watered: 0, gifts: [], placed: {} };
    if (today.date < saved.day || (today.date === saved.day && today.totalKeys === saved.lastTotal)) return saved;
    let gained = Math.max(0, today.totalKeys - saved.lastTotal);
    if (today.date > saved.day) {
      const history = await api.activity.getHistory(120);
      gained = today.totalKeys;
      for (const day of history) {
        if (day.date === saved.day) gained += Math.max(0, day.totalKeys - saved.lastTotal);
        else if (day.date > saved.day && day.date < today.date) gained += day.totalKeys;
      }
    }
    return { ...saved, day: today.date, lastTotal: today.totalKeys, presses: saved.presses + gained };
  }

  async function syncPresses() {
    const next = await withCurrentPresses(state, await api.activity.getDay());
    if (next !== state || (!nativePanel && dockSignature === undefined)) await save(next);
  }

  async function refreshDesktop() {
    const [saved, today] = await Promise.all([api.storage.get(key), api.activity.getDay()]);
    state = await withCurrentPresses(saved, today);
    paint(layout());
    const water = waterCount();
    miniWater.hidden = !water;
    miniWater.textContent = `💧 ${water}`;
    desktopTree.title = `${stages[stageIndex()].name} · ${water} 份水`;
  }

  waterButton.addEventListener('click', () => queue(async () => {
    if (pouring || !waterCount()) return;
    const previousStage = stageIndex();
    const previousBranches = extraBranches();
    pouring = true;
    try {
      await save({ ...state, watered: state.watered + 1 });
    } finally {
      setTimeout(() => { pouring = false; render(); }, 750);
    }
    if (stageIndex() !== previousStage || extraBranches() !== previousBranches) {
      say('长出新枝了！打开装饰盒看看。');
      boxButton.animate?.([{ background: '#f9e9a7' }, { background: '#fffdf6' }], 900);
    } else {
      say('浇好啦。');
    }
  }));

  boxButton.addEventListener('click', () => {
    if (!state) return;
    tray.hidden = !tray.hidden;
    if (tray.hidden) {
      selected = undefined;
      editing = undefined;
    }
    render();
  });

  queue(async () => {
    const [host] = await Promise.all([api.ready(), loadSprites()]);
    desktopMode = host?.mode === 'companion-dock';
    nativePanel = host?.mode === 'companion-panel';
    document.documentElement.classList.toggle('native-sapling', desktopMode || nativePanel);
    if (desktopMode) {
      document.querySelector('.garden').hidden = true;
      desktopTree.hidden = false;
      ctx = miniCanvas.getContext('2d');
      desktopTree.addEventListener('click', () => queue(() => api.window.openCompanionPanel()));
      api.on('companion-changed', () => queue(refreshDesktop));
      await refreshDesktop();
      setInterval(() => queue(refreshDesktop), 4500);
      return;
    }
    if (nativePanel) {
      closeButton.hidden = false;
      closeButton.addEventListener('click', () => queue(() => api.window.close()));
      await api.dock.clear();
    }
    state = await api.storage.get(key);
    if (state) render();
    await syncPresses();
    setInterval(() => queue(syncPresses), 4500);
  });
})();
