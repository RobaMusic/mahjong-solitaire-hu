"use strict";

(() => {
  const STORAGE_KEY = "csaladiJatekok_v13";
  const OLD_KEYS = [
    "csaladiJatekok_v12",
    "csaladiJatekok_v11",
    "csaladiJatekok_v10",
    "csaladiJatekok_v9",
    "csaladiJatekok_v8",
    "csaladiJatekok_v7",
    "csaladiJatekok_v6",
    "csaladiJatekok_v5",
    "csaladiJatekok_v4",
    "csaladiJatekok_v3",
    "csaladiJatekok_v2"
  ];

  const $ = id => document.getElementById(id);
  const suits = ["♠", "♥", "♦", "♣"];

  function defaultData() {
    return {
      users: [{
        name: "Játékos 1",
        mahLevel: 1,
        solLevel: 1,
        mahSize: 36,
        solDrawMode: 1
      }],
      active: 0
    };
  }

  function loadData() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);

      if (!raw) {
        for (const key of OLD_KEYS) {
          raw = localStorage.getItem(key);
          if (raw) break;
        }
      }

      const saved = JSON.parse(raw || "null");

      if (!saved || !Array.isArray(saved.users) || !saved.users.length) {
        return defaultData();
      }

      saved.users = saved.users.map((user, index) => ({
        name: String(user.name || `Játékos ${index + 1}`).slice(0, 24),
        mahLevel: Math.max(1, Number(user.mahLevel) || 1),
        solLevel: Math.max(1, Number(user.solLevel) || 1),
        mahSize: [36, 72, 108, 144].includes(Number(user.mahSize))
          ? Number(user.mahSize)
          : 36,
        solDrawMode: Number(user.solDrawMode) === 3 ? 3 : 1
      }));

      saved.active = Math.max(
        0,
        Math.min(Number(saved.active) || 0, saved.users.length - 1)
      );

      return saved;
    } catch {
      return defaultData();
    }
  }

  const data = loadData();
  const player = () => data.users[data.active];

  let chosenGame = "mahjong";

  let mahTiles = [];
  let mahTray = [null, null, null, null];
  let mahSelected = null;
  let mahSize = 36;
  let mahCols = 8;
  let mahRows = 4;
  let mahHistory = [];
  let mahMatchedPairs = 0;
  let mahGameOver = false;
  let mahWon = false;
  let mahStartedAt = 0;
  let mahTimerHandle = null;
  let mahResizeObserver = null;

  let stock = [];
  let waste = [];
  let foundations = [[], [], [], []];
  let tableau = [];
  let selected = null;
  let history = [];
  let lastTap = { key: "", time: 0 };
  let solitaireWon = false;
  let messageTimer = null;

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // A játék mentés nélkül is használható.
    }
  }

  function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  function showMessage(text, duration = 2600) {
    const box = $("gameMessage");
    box.textContent = text;

    if (messageTimer) {
      clearTimeout(messageTimer);
      messageTimer = null;
    }

    if (text && duration > 0) {
      messageTimer = setTimeout(() => {
        box.textContent = "";
        messageTimer = null;
      }, duration);
    }
  }

  function clearMessage() {
    if (messageTimer) clearTimeout(messageTimer);
    messageTimer = null;
    $("gameMessage").textContent = "";
  }

  function updateHome() {
    const select = $("profileSelect");
    select.innerHTML = "";

    data.users.forEach((user, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = user.name;
      select.appendChild(option);
    });

    select.value = String(data.active);
    $("mahHomeLevel").textContent = `Mahjong · ${player().mahLevel}. szint`;
    $("solHomeLevel").textContent = `Solitaire · ${player().solLevel}. szint`;
    $("mahSize").value = String(player().mahSize);
    $("solDrawMode").value = String(player().solDrawMode);
  }

  function chooseGame(game) {
    chosenGame = game;

    document.querySelectorAll(".game-choice").forEach(button => {
      button.classList.toggle("selected", button.dataset.game === game);
    });

    $("mahjongSettings").hidden = game !== "mahjong";
    $("solitaireSettings").hidden = game !== "solitaire";
  }

  function updateSolUndoButton() {
    $("undoButton").disabled = history.length === 0;
  }

  $("profileSelect").addEventListener("change", event => {
    data.active = Number(event.target.value);
    save();
    updateHome();
  });

  $("mahSize").addEventListener("change", event => {
    const size = Number(event.target.value);

    if ([36, 72, 108, 144].includes(size)) {
      player().mahSize = size;
      save();
      updateHome();
    }
  });

  $("solDrawMode").addEventListener("change", event => {
    const mode = Number(event.target.value) === 3 ? 3 : 1;
    player().solDrawMode = mode;
    save();
  });

  $("addProfile").addEventListener("click", () => {
    const name = prompt("Írd be a játékos nevét:");
    if (!name || !name.trim()) return;

    data.users.push({
      name: name.trim().slice(0, 24),
      mahLevel: 1,
      solLevel: 1,
      mahSize: 36,
      solDrawMode: 1
    });

    data.active = data.users.length - 1;
    save();
    updateHome();
  });

  $("deleteProfile").addEventListener("click", () => {
    if (data.users.length <= 1) {
      alert("Legalább egy játékosprofilnak maradnia kell.");
      return;
    }

    if (!confirm(`Biztosan törlöd ezt a profilt: ${player().name}?`)) return;

    data.users.splice(data.active, 1);
    data.active = Math.max(0, data.active - 1);
    save();
    updateHome();
  });

  document.querySelectorAll(".game-choice").forEach(button => {
    button.addEventListener("click", () => chooseGame(button.dataset.game));
  });

  $("startGame").addEventListener("click", () => {
    $("homeScreen").hidden = true;
    $("gameScreen").hidden = false;

    if (chosenGame === "mahjong") startMahjong();
    else startSolitaire();
  });

  $("backHome").addEventListener("click", () => {
    stopMahjongTimer();
    disconnectMahjongResize();
    $("gameScreen").hidden = true;
    $("homeScreen").hidden = false;
    clearMessage();
    updateHome();
  });

  $("newGame").addEventListener("click", () => {
    if (chosenGame === "mahjong") startMahjong();
    else startSolitaire();
  });

  $("extraAction").addEventListener("click", () => {
    if (chosenGame === "mahjong") reshuffleMahjong();
  });

  $("undoButton").addEventListener("click", () => {
    if (chosenGame === "mahjong") undoMahjong();
    else undoSolitaire();
  });

  $("autoButton").addEventListener("click", autoFinish);

  // ---------------- Mahjong ----------------

  function buildMahjongFacePool() {
    const symbols = [
      "🌸", "🌼", "🌺", "🌻", "🌷", "🌹", "🪷", "🪻",
      "🏵️", "🥀", "🌱", "🌿", "🍀", "🍁", "🍂", "🍃",
      "🐼", "🐉", "🐢", "🦋", "🐟", "🦊", "🐦", "🦢",
      "🐈", "🦌", "🐇", "🐘", "🐸", "🐬", "🦉", "🐝",
      "🦜", "🐕", "🦚", "🦩", "🦖", "🐙", "🐳", "🐿️",
      "🏯", "🏮", "🏛️", "🏠", "🌉", "🗼", "🏰", "⛩️",
      "🏘️", "🛕", "🏙️", "🏟️", "🏕️", "⛺", "🎎", "🪁",
      "☀️", "🌙", "⭐", "☁️", "🎐", "🥁", "🪭", "🔔",
      "🧧", "🎋", "🪨", "💎", "🌈", "🌊", "🏔️", "🪵",
      "🥮", "🍵", "🫖", "🏺", "🪕", "🧿", "🪔", "🎏",
      "🪸", "🪺", "🌳", "🌴", "🌵", "🪷"
    ];

    return [...new Set(symbols)].map((symbol, index) => ({
      id: `picture-${index}-${symbol}`,
      symbol
    }));
  }

  function mahjongLayoutConfig(size) {
    if (size === 36) return { cols: 8, rows: 4, upper: 4 };
    if (size === 72) return { cols: 10, rows: 6, upper: 12 };
    if (size === 108) return { cols: 12, rows: 7, upper: 24 };
    return { cols: 12, rows: 9, upper: 36 };
  }

  function createMahjongPositions(size) {
    const { cols, rows, upper } = mahjongLayoutConfig(size);
    const baseCount = size - upper;
    const positions = [];

    for (let i = 0; i < baseCount; i++) {
      positions.push({
        x: i % cols,
        y: Math.floor(i / cols),
        layer: 0
      });
    }

    const candidates = positions.filter(pos =>
      pos.x >= Math.floor(cols * 0.25) &&
      pos.x < Math.ceil(cols * 0.75) &&
      pos.y >= Math.floor(rows * 0.2) &&
      pos.y < Math.ceil(rows * 0.8)
    );

    shuffle(candidates);

    candidates.slice(0, upper).forEach(pos => {
      positions.push({ x: pos.x, y: pos.y, layer: 1 });
    });

    return { positions, cols, rows };
  }

  function makeMahjongDeal(size) {
    const { positions, cols, rows } = createMahjongPositions(size);
    const pairCount = size / 2;
    const facePool = shuffle(buildMahjongFacePool());

    if (facePool.length < pairCount) {
      throw new Error("Nincs elegendő különböző lapkakép ehhez a táblamérethez.");
    }

    const deck = [];
    facePool.slice(0, pairCount).forEach(face => {
      deck.push({ ...face }, { ...face });
    });
    shuffle(deck);

    const tiles = positions.map((position, index) => ({
      ...position,
      ...deck[index],
      removed: false
    }));

    return { tiles, cols, rows };
  }

  function startMahjong() {
    chooseGame("mahjong");
    $("mahjongGame").hidden = false;
    $("solitaireGame").hidden = true;
    $("gameTitle").textContent = "🀄 Mahjong";
    $("mahTimer").hidden = false;
    $("undoButton").hidden = false;
    $("autoButton").hidden = true;
    $("extraAction").hidden = false;
    $("extraAction").innerHTML =
      '<span class="button-icon">⤨</span><span class="button-label"> Újrakeverés</span>';
    $("extraAction").setAttribute("aria-label", "Újrakeverés");

    mahSize = Number(player().mahSize) || 36;

    const deal = makeMahjongDeal(mahSize);
    mahTiles = deal.tiles;
    mahCols = deal.cols;
    mahRows = deal.rows;
    mahTray = [null, null, null, null];
    mahSelected = null;
    mahHistory = [];
    mahMatchedPairs = 0;
    mahGameOver = false;
    mahWon = false;

    $("gameLevel").textContent =
      `${player().name} · ${player().mahLevel}. szint · ${mahSize} lapka`;

    clearMessage();
    updateMahjongTimer(true);
    updateMahUndoButton();
    connectMahjongResize();
    requestAnimationFrame(renderMahjong);
  }

  function isMahjongTileFree(tile) {
    if (tile.removed || mahGameOver || mahWon) return false;

    const covered = mahTiles.some(other =>
      !other.removed &&
      other.layer > tile.layer &&
      other.x === tile.x &&
      other.y === tile.y
    );

    if (covered) return false;

    const leftBlocked = mahTiles.some(other =>
      !other.removed &&
      other.layer === tile.layer &&
      other.y === tile.y &&
      other.x === tile.x - 1
    );

    const rightBlocked = mahTiles.some(other =>
      !other.removed &&
      other.layer === tile.layer &&
      other.y === tile.y &&
      other.x === tile.x + 1
    );

    return !leftBlocked || !rightBlocked;
  }

  function calculateMahjongTileSize() {
    const scroller = document.querySelector(".mahjong-scroll");
    const board = $("mahjongBoard");

    const availableWidth = Math.max(180, scroller.clientWidth - 24);
    const availableHeight = Math.max(160, scroller.clientHeight - 24);

    const gapX = availableWidth < 420 ? 2 : 5;
    const gapY = availableWidth < 420 ? 3 : 5;
    const aspect = 1.28;

    const fitWidth =
      (availableWidth - (mahCols - 1) * gapX - 16) / mahCols;
    const fitHeight =
      (availableHeight - (mahRows - 1) * gapY - 16) /
      (mahRows * aspect);

    const tileW = Math.max(22, Math.floor(Math.min(112, fitWidth, fitHeight)));
    const tileH = Math.round(tileW * aspect);
    const layerOffset = Math.max(3, Math.round(tileW * 0.09));
    const symbolSize = Math.max(17, Math.round(tileW * 0.68));

    board.style.setProperty("--tile-w", `${tileW}px`);
    board.style.setProperty("--tile-h", `${tileH}px`);
    board.style.setProperty("--tile-gap-x", `${gapX}px`);
    board.style.setProperty("--tile-gap-y", `${gapY}px`);
    board.style.setProperty("--symbol-size", `${symbolSize}px`);

    return { tileW, tileH, gapX, gapY, layerOffset };
  }

  function renderMahjong() {
    const board = $("mahjongBoard");
    if (!board) return;

    const { tileW, tileH, gapX, gapY, layerOffset } =
      calculateMahjongTileSize();

    board.style.width =
      `${mahCols * tileW + (mahCols - 1) * gapX + 16 + layerOffset}px`;
    board.style.height =
      `${mahRows * tileH + (mahRows - 1) * gapY + 16 + layerOffset}px`;
    board.innerHTML = "";

    mahTiles.forEach((tile, index) => {
      if (tile.removed) return;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "mah-tile board-tile";

      if (!isMahjongTileFree(tile)) button.classList.add("blocked");
      if (mahSelected === index) button.classList.add("selected");

      button.style.left =
        `${8 + tile.x * (tileW + gapX) + tile.layer * layerOffset}px`;
      button.style.top =
        `${8 + tile.y * (tileH + gapY) - tile.layer * layerOffset}px`;
      button.style.zIndex = String(tile.layer * 100 + tile.y * 10 + tile.x);
      button.disabled = !isMahjongTileFree(tile);
      button.setAttribute("aria-label", "Mahjong lapka");
      button.innerHTML = `<span class="tile-symbol">${tile.symbol}</span>`;
      button.addEventListener("click", () => pickMahjongTile(index));

      board.appendChild(button);
    });

    $("mahRemaining").textContent =
      `Hátralévő lapka: ${
        mahTiles.filter(tile => !tile.removed).length +
        mahTray.filter(Boolean).length
      }`;
    $("mahMatched").textContent = `Párok: ${mahMatchedPairs}`;

    renderTray();
    updateMahUndoButton();
  }

  function renderTray() {
    const tray = $("mahTray");
    tray.innerHTML = "";

    mahTray.forEach((tile, index) => {
      const slot = document.createElement("div");
      slot.className = "tray-slot";

      if (tile) {
        slot.classList.add("filled");

        const piece = document.createElement("div");
        piece.className = "mah-tile";
        piece.setAttribute("aria-label", "Mahjong lapka a tálcán");
        piece.innerHTML = `<span class="tile-symbol">${tile.symbol}</span>`;
        slot.appendChild(piece);
      } else {
        slot.setAttribute("aria-label", `Üres tálcahely ${index + 1}`);
      }

      tray.appendChild(slot);
    });
  }

  function mahjongSnapshot() {
    return JSON.stringify({
      tiles: mahTiles,
      tray: mahTray,
      selected: mahSelected,
      matchedPairs: mahMatchedPairs,
      gameOver: mahGameOver,
      won: mahWon
    });
  }

  function updateMahUndoButton() {
    $("undoButton").disabled = mahHistory.length === 0;
  }

  function recordMahjongUndo() {
    mahHistory.push(mahjongSnapshot());
    if (mahHistory.length > 100) mahHistory.shift();
    updateMahUndoButton();
  }

  function undoMahjong() {
    if (!mahHistory.length || mahWon) return;

    const state = JSON.parse(mahHistory.pop());
    mahTiles = state.tiles;
    mahTray = state.tray;
    mahSelected = state.selected;
    mahMatchedPairs = state.matchedPairs;
    mahGameOver = state.gameOver;
    mahWon = state.won;

    clearMessage();
    renderMahjong();
  }

  function pickMahjongTile(index) {
    if (mahGameOver || mahWon) return;

    const tile = mahTiles[index];
    if (!isMahjongTileFree(tile)) return;

    recordMahjongUndo();

    const matchingTrayIndex = mahTray.findIndex(
      held => held && held.id === tile.id
    );

    if (matchingTrayIndex !== -1) {
      tile.removed = true;
      mahTray[matchingTrayIndex] = null;
      mahSelected = null;
      mahMatchedPairs++;
      clearMessage();
      renderMahjong();

      const remainingOnBoard = mahTiles.some(item => !item.removed);
      const remainingInTray = mahTray.some(Boolean);

      if (!remainingOnBoard && !remainingInTray) {
        finishMahjong();
      } else if (!hasFreeMahjongTiles() && remainingOnBoard) {
        setMahjongStuckMessage();
      }
      return;
    }

    const emptyIndex = mahTray.findIndex(held => held === null);

    if (emptyIndex === -1) {
      mahHistory.pop();
      updateMahUndoButton();
      mahSelected = null;
      setMahjongStuckMessage();
      renderMahjong();
      return;
    }

    /*
     * Egy koppintás: a lap a tálcába kerül és az eredeti helyéről
     * eltűnik. Így nem választható ki másodszor ugyanaz a táblalap.
     */
    mahTray[emptyIndex] = { ...tile };
    tile.removed = true;
    mahSelected = null;

    clearMessage();
    renderMahjong();

    const remainingOnBoard = mahTiles.some(item => !item.removed);

    if (!remainingOnBoard && mahTray.some(Boolean)) {
      mahGameOver = true;
      showMessage(
        "A táblán elfogytak a lapkák, de a tálcán maradt páratlan lapka. Keverd újra a leosztást.",
        0
      );
      renderMahjong();
      return;
    }

    if (mahTray.every(Boolean)) {
      mahGameOver = true;
      setMahjongStuckMessage();
      renderMahjong();
      return;
    }

    if (!hasFreeMahjongTiles() && remainingOnBoard) {
      mahGameOver = true;
      setMahjongStuckMessage();
      renderMahjong();
    }
  }

  function hasFreeMahjongTiles() {
    return mahTiles.some(tile => !tile.removed && isMahjongTileFree(tile));
  }

  function setMahjongStuckMessage() {
    mahGameOver = true;
    showMessage(
      "A leosztás elakadt: nincs szabad tálcahely vagy választható lap. Válaszd az Újrakeverést vagy az Új játékot.",
      0
    );
  }

  function finishMahjong() {
    mahWon = true;
    mahGameOver = true;
    stopMahjongTimer();

    const elapsedSeconds = Math.floor((Date.now() - mahStartedAt) / 1000);
    const completedLevel = player().mahLevel;

    player().mahLevel++;
    save();
    updateHome();

    $("gameLevel").textContent =
      `${player().name} · ${completedLevel}. szint kész`;

    showMessage(
      `Gratulálok! Megoldottad ${formatTime(elapsedSeconds)} alatt.`,
      0
    );
  }

  function reshuffleMahjong() {
    if (chosenGame !== "mahjong") return;

    const confirmed = confirm(
      "Újrakevered a lapkákat? Ez új leosztást és új időmérést indít."
    );

    if (confirmed) startMahjong();
  }

  function updateMahjongTimer(reset = false) {
    if (reset) {
      stopMahjongTimer();
      mahStartedAt = Date.now();
      $("mahTimer").textContent = "00:00";
      mahTimerHandle = setInterval(updateMahjongTimer, 1000);
      return;
    }

    if (!mahStartedAt || mahWon) return;

    const elapsed = Math.floor((Date.now() - mahStartedAt) / 1000);
    $("mahTimer").textContent = formatTime(elapsed);
  }

  function stopMahjongTimer() {
    if (mahTimerHandle) {
      clearInterval(mahTimerHandle);
      mahTimerHandle = null;
    }
  }

  function connectMahjongResize() {
    disconnectMahjongResize();

    const scroller = document.querySelector(".mahjong-scroll");

    if ("ResizeObserver" in window) {
      mahResizeObserver = new ResizeObserver(() => {
        requestAnimationFrame(renderMahjong);
      });
      mahResizeObserver.observe(scroller);
    }
  }

  function disconnectMahjongResize() {
    if (mahResizeObserver) {
      mahResizeObserver.disconnect();
      mahResizeObserver = null;
    }
  }

  function formatTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
      return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }

    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  // ---------------- Solitaire ----------------

  function rankLabel(rank) {
    if (rank === 1) return "A";
    if (rank === 11) return "J";
    if (rank === 12) return "Q";
    if (rank === 13) return "K";
    return String(rank);
  }

  function isRed(card) {
    return card.suit === "♥" || card.suit === "♦";
  }

  function cardMarkup(card) {
    const faceCard = card.rank >= 11;
    const center = faceCard
      ? `<span class="face-rank">${rankLabel(card.rank)}</span>
         <span class="face-suit">${card.suit}</span>`
      : `<span class="big-suit">${card.suit}</span>`;

    return `
      <span class="corner">${rankLabel(card.rank)}<br>${card.suit}</span>
      <span class="card-center">${center}</span>
      <span class="corner bottom">${rankLabel(card.rank)}<br>${card.suit}</span>
    `;
  }

  function solSnapshot() {
    return JSON.stringify({
      stock,
      waste,
      foundations,
      tableau,
      selected,
      won: solitaireWon
    });
  }

  function restoreSolSnapshot(saved) {
    stock = saved.stock;
    waste = saved.waste;
    foundations = saved.foundations;
    tableau = saved.tableau;
    selected = saved.selected;
    solitaireWon = saved.won;
  }

  function recordSolUndo() {
    history.push(solSnapshot());
    if (history.length > 100) history.shift();
    updateSolUndoButton();
  }

  function undoSolitaire() {
    if (!history.length) return;

    restoreSolSnapshot(JSON.parse(history.pop()));
    lastTap = { key: "", time: 0 };
    clearMessage();
    renderSolitaire();
  }

  function startSolitaire() {
    chooseGame("solitaire");
    stopMahjongTimer();
    disconnectMahjongResize();
    $("mahjongGame").hidden = true;
    $("solitaireGame").hidden = false;
    $("gameTitle").textContent = "Klondike";
    $("mahTimer").hidden = true;
    $("extraAction").hidden = true;
    $("undoButton").hidden = false;
    $("autoButton").hidden = false;
    clearMessage();

    const deck = [];

    for (const suit of suits) {
      for (let rank = 1; rank <= 13; rank++) {
        deck.push({ suit, rank, faceUp: false });
      }
    }

    shuffle(deck);

    tableau = Array.from({ length: 7 }, (_, column) => {
      const pile = deck.splice(0, column + 1);
      pile.forEach((card, index) => {
        card.faceUp = index === pile.length - 1;
      });
      return pile;
    });

    // 52 kártyából 28 oszlopokba kerül, 24 a húzópakliba.
    stock = deck;
    waste = [];
    foundations = [[], [], [], []];
    selected = null;
    history = [];
    lastTap = { key: "", time: 0 };
    solitaireWon = false;

    const drawMode = player().solDrawMode === 3 ? 3 : 1;
    $("gameLevel").textContent =
      `${player().name} · ${player().solLevel}. szint · húzás ${drawMode}`;

    renderSolitaire();
  }

  function createCardButton(card, extraClass, handler) {
    const button = document.createElement("button");
    button.className =
      `card ${isRed(card) ? "red" : "black"} ${extraClass || ""}`;
    button.innerHTML = cardMarkup(card);
    button.setAttribute(
      "aria-label",
      `${rankLabel(card.rank)} ${isRed(card) ? "piros" : "fekete"} ${card.suit}`
    );
    button.addEventListener("click", handler);
    return button;
  }

  function renderSolitaire() {
    const board = $("solitaireBoard");
    const style = getComputedStyle(board);
    const stepUp = parseFloat(style.getPropertyValue("--step-up")) || 25;
    const stepDown = parseFloat(style.getPropertyValue("--step-down")) || 16;
    const firstColumnWidth = board.clientWidth > 0
      ? (board.clientWidth - 10 - 6 * 3) / 7
      : 45;
    const cardHeight = Math.max(58, Math.round(firstColumnWidth * 1.43));

    board.style.setProperty("--card-h", `${cardHeight}px`);
    board.innerHTML = "";

    const stockSlot = document.createElement("div");
    stockSlot.className = "pile stock";

    const stockButton = document.createElement("button");
    stockButton.className = `card ${stock.length ? "back" : ""}`;
    stockButton.innerHTML = stock.length
      ? '<span class="stock-label">✦</span>'
      : '<span class="stock-label">↻</span>';
    stockButton.setAttribute(
      "aria-label",
      stock.length
        ? `Lap húzása, ${stock.length} lap maradt`
        : `Pakli visszaforgatása, ${waste.length} lap`
    );
    stockButton.addEventListener("click", drawStock);
    stockSlot.appendChild(stockButton);

    const countBadge = document.createElement("span");
    countBadge.className = "stock-count";
    countBadge.textContent = String(stock.length);
    countBadge.setAttribute(
      "aria-label",
      `${stock.length} lap maradt a húzópakliban`
    );
    stockSlot.appendChild(countBadge);

    board.appendChild(stockSlot);

    const wasteSlot = document.createElement("div");
    wasteSlot.className = "pile waste";

    if (waste.length) {
      wasteSlot.appendChild(createCardButton(
        waste[waste.length - 1],
        selected?.type === "waste" ? "selected" : "",
        event => {
          event.stopPropagation();
          tapWaste();
        }
      ));
    }

    board.appendChild(wasteSlot);
    board.appendChild(document.createElement("div"));

    foundations.forEach((pile, index) => {
      const slot = document.createElement("div");
      slot.className = "pile foundation";

      if (pile.length) {
        slot.appendChild(createCardButton(
          pile[pile.length - 1],
          selected?.type === "foundation" && selected.index === index
            ? "selected"
            : "",
          event => {
            event.stopPropagation();
            tapFoundation(index);
          }
        ));
      } else {
        slot.textContent = suits[index];
        slot.addEventListener("click", () => moveToFoundation(index));
      }

      board.appendChild(slot);
    });

    tableau.forEach((pile, column) => {
      const holder = document.createElement("div");
      holder.className = "pile tableau";

      if (!pile.length && selected) holder.classList.add("empty-target");

      const height = pile.length
        ? cardHeight + pile.reduce(
            (sum, card) => sum + (card.faceUp ? stepUp : stepDown),
            0
          ) + 8
        : cardHeight + 8;

      holder.style.height = `${height}px`;

      holder.addEventListener("click", event => {
        if (event.target === holder) moveToTableau(column);
      });

      let top = 2;

      pile.forEach((card, index) => {
        const button = document.createElement("button");
        button.className = "card";

        if (card.faceUp) {
          button.classList.add(isRed(card) ? "red" : "black");
          button.innerHTML = cardMarkup(card);
          button.setAttribute(
            "aria-label",
            `${rankLabel(card.rank)} ${isRed(card) ? "piros" : "fekete"} ${card.suit}`
          );
        } else {
          button.classList.add("back");
          button.innerHTML = '<span class="stock-label">✦</span>';
          button.setAttribute("aria-label", "Lefordított lap");
        }

        button.style.top = `${top}px`;
        button.style.zIndex = String(index + 1);

        if (
          selected?.type === "tableau" &&
          selected.column === column &&
          index >= selected.index
        ) {
          button.classList.add("selected");
          button.style.zIndex = String(index + 50);
        }

        button.addEventListener("click", event => {
          event.stopPropagation();

          if (!card.faceUp) {
            flipTop(column);
            return;
          }

          tapTableau(column, index);
        });

        holder.appendChild(button);
        top += card.faceUp ? stepUp : stepDown;
      });

      board.appendChild(holder);
    });

    updateSolUndoButton();
  }

  function drawStock() {
    if (!stock.length && !waste.length) return;

    recordSolUndo();

    if (!stock.length) {
      // A dobópakli visszaforgatásakor mindegyik lap újra húzható.
      stock = waste.reverse().map(card => ({
        ...card,
        faceUp: false
      }));
      waste = [];
      selected = null;
      lastTap = { key: "", time: 0 };
      renderSolitaire();
      return;
    }

    const drawCount = player().solDrawMode === 3 ? 3 : 1;

    for (let i = 0; i < drawCount && stock.length; i++) {
      const card = stock.pop();
      card.faceUp = true;
      waste.push(card);
    }

    selected = null;
    lastTap = { key: "", time: 0 };
    renderSolitaire();
  }

  function flipTop(column) {
    const pile = tableau[column];

    if (!pile.length || pile[pile.length - 1].faceUp) return;

    recordSolUndo();
    pile[pile.length - 1].faceUp = true;
    renderSolitaire();
  }

  function selectedSolCards() {
    if (!selected) return [];

    if (selected.type === "waste") {
      return waste.length ? [waste[waste.length - 1]] : [];
    }

    if (selected.type === "foundation") {
      const pile = foundations[selected.index];
      return pile.length ? [pile[pile.length - 1]] : [];
    }

    if (selected.type === "tableau") {
      return tableau[selected.column].slice(selected.index);
    }

    return [];
  }

  function removeSelectedSolCards() {
    if (!selected) return [];

    if (selected.type === "waste") {
      const card = waste.pop();
      return card ? [card] : [];
    }

    if (selected.type === "foundation") {
      // A célkupacból a legfelső lapot vissza lehet venni.
      const card = foundations[selected.index].pop();
      return card ? [card] : [];
    }

    if (selected.type === "tableau") {
      const pile = tableau[selected.column];
      const moved = pile.splice(selected.index);

      if (pile.length && !pile[pile.length - 1].faceUp) {
        pile[pile.length - 1].faceUp = true;
      }

      return moved;
    }

    return [];
  }

  function canMoveToTableau(column) {
    if (!selected) return false;

    const cards = selectedSolCards();

    if (!cards.length || cards.some(card => !card.faceUp)) return false;
    if (selected.type === "tableau" && selected.column === column) return false;

    const first = cards[0];
    const destination = tableau[column];

    if (!destination.length) {
      return first.rank === 13;
    }

    const top = destination[destination.length - 1];

    return top.faceUp &&
      isRed(top) !== isRed(first) &&
      top.rank === first.rank + 1;
  }

  function moveToTableau(column) {
    if (!selected) return false;

    if (!canMoveToTableau(column)) {
      showMessage("Ide váltakozó színű, eggyel kisebb lap vagy király kerülhet.");
      return false;
    }

    recordSolUndo();
    tableau[column].push(...removeSelectedSolCards());
    selected = null;
    lastTap = { key: "", time: 0 };
    clearMessage();
    renderSolitaire();
    return true;
  }

  function canMoveToFoundation(index, card) {
    const pile = foundations[index];
    const top = pile[pile.length - 1];

    if (!top) return card.rank === 1;

    return top.suit === card.suit &&
      card.rank === top.rank + 1;
  }

  function moveToFoundation(index) {
    if (!selected) return false;

    const cards = selectedSolCards();

    if (cards.length !== 1) {
      showMessage("Célkupacra egyszerre csak egy lap tehető.");
      return false;
    }

    if (!canMoveToFoundation(index, cards[0])) {
      showMessage("Erre a célkupacra most nem tehető le ez a lap.");
      return false;
    }

    recordSolUndo();
    foundations[index].push(removeSelectedSolCards()[0]);
    selected = null;
    lastTap = { key: "", time: 0 };
    clearMessage();
    renderSolitaire();
    checkSolitaireWin();
    return true;
  }

  function tapFoundation(index) {
    if (selected?.type === "foundation" && selected.index === index) {
      selected = null;
      renderSolitaire();
      return;
    }

    if (selected) {
      const cards = selectedSolCards();

      if (cards.length === 1 && canMoveToFoundation(index, cards[0])) {
        moveToFoundation(index);
      } else {
        showMessage("Ez a lap nem tehető erre a célkupacra.");
      }

      return;
    }

    // Kijelöléskor a célkupac tetején lévő lap válik mozgathatóvá.
    selected = { type: "foundation", index };
    clearMessage();
    renderSolitaire();
  }

  function detectDouble(key) {
    const now = Date.now();
    const isDouble = lastTap.key === key && now - lastTap.time < 500;
    lastTap = { key, time: now };
    return isDouble;
  }

  function tapWaste() {
    if (detectDouble("waste")) {
      if (!selected || selected.type !== "waste") {
        selected = { type: "waste" };
      }

      if (!autoMoveSelected()) renderSolitaire();
      return;
    }

    selected = selected?.type === "waste"
      ? null
      : { type: "waste" };

    renderSolitaire();
  }

  function tapTableau(column, index) {
    const key = `tableau-${column}-${index}`;

    if (detectDouble(key)) {
      const alreadySelected =
        selected?.type === "tableau" &&
        selected.column === column &&
        selected.index === index;

      if (!alreadySelected) {
        selected = { type: "tableau", column, index };
      }

      if (!autoMoveSelected()) renderSolitaire();
      return;
    }

    if (selected) {
      if (
        selected.type === "tableau" &&
        selected.column === column &&
        index >= selected.index
      ) {
        selected = { type: "tableau", column, index };
        renderSolitaire();
        return;
      }

      if (
        !(selected.type === "tableau" && selected.column === column) &&
        index === tableau[column].length - 1
      ) {
        if (moveToTableau(column)) return;
        renderSolitaire();
        return;
      }
    }

    selected = { type: "tableau", column, index };
    renderSolitaire();
  }

  function autoMoveSelected() {
    if (!selected) return false;

    const cards = selectedSolCards();
    if (!cards.length || cards.some(card => !card.faceUp)) return false;

    if (cards.length === 1) {
      const foundationIndex = foundations.findIndex((pile, index) =>
        canMoveToFoundation(index, cards[0])
      );

      if (foundationIndex !== -1) {
        return moveToFoundation(foundationIndex);
      }
    }

    const first = cards[0];

    const target = tableau.findIndex((pile, index) => {
      if (
        selected.type === "tableau" &&
        selected.column === index
      ) {
        return false;
      }

      if (!pile.length) return first.rank === 13;

      const top = pile[pile.length - 1];

      return top.faceUp &&
        isRed(top) !== isRed(first) &&
        top.rank === first.rank + 1;
    });

    return target !== -1 ? moveToTableau(target) : false;
  }

  function autoFinish() {
    if (tableau.some(pile => pile.some(card => !card.faceUp))) {
      showMessage("Előbb fordítsd fel az oszlopokban maradt lapokat.");
      return;
    }

    const before = JSON.parse(solSnapshot());
    let moved = false;
    let recycled = false;
    let safety = 0;

    while (safety++ < 400) {
      let didMove = false;

      if (waste.length) {
        const card = waste[waste.length - 1];
        const index = foundations.findIndex((pile, i) =>
          canMoveToFoundation(i, card)
        );

        if (index !== -1) {
          foundations[index].push(waste.pop());
          didMove = moved = true;
        }
      }

      if (!didMove) {
        for (const pile of tableau) {
          if (!pile.length) continue;

          const card = pile[pile.length - 1];
          const index = foundations.findIndex((f, i) =>
            canMoveToFoundation(i, card)
          );

          if (index !== -1) {
            foundations[index].push(pile.pop());
            didMove = moved = true;
            break;
          }
        }
      }

      if (didMove) continue;

      if (stock.length) {
        const drawCount = player().solDrawMode === 3 ? 3 : 1;

        for (let i = 0; i < drawCount && stock.length; i++) {
          const card = stock.pop();
          card.faceUp = true;
          waste.push(card);
        }

        continue;
      }

      if (waste.length && !recycled) {
        stock = waste.reverse().map(card => ({
          ...card,
          faceUp: false
        }));
        waste = [];
        recycled = true;
        continue;
      }

      break;
    }

    if (!moved) {
      restoreSolSnapshot(before);
      renderSolitaire();
      showMessage("Most nincs automatikusan befejezhető lépés.");
      return;
    }

    history.push(JSON.stringify(before));
    if (history.length > 100) history.shift();

    selected = null;
    lastTap = { key: "", time: 0 };
    clearMessage();
    renderSolitaire();
    checkSolitaireWin();
  }

  function checkSolitaireWin() {
    if (solitaireWon) return;

    const total = foundations.reduce((sum, pile) => sum + pile.length, 0);
    if (total !== 52) return;

    solitaireWon = true;
    const completed = player().solLevel;
    player().solLevel++;
    save();
    updateHome();

    $("gameLevel").textContent =
      `${player().name} · ${completed}. szint kész`;

    showMessage("Gratulálok! Minden lap a helyére került.", 6000);
  }

  window.addEventListener("resize", () => {
    if ($("gameScreen").hidden) return;

    if (chosenGame === "mahjong") {
      requestAnimationFrame(renderMahjong);
    } else {
      renderSolitaire();
    }
  });

  window.addEventListener("orientationchange", () => {
    setTimeout(() => {
      if ($("gameScreen").hidden) return;

      if (chosenGame === "mahjong") renderMahjong();
      else renderSolitaire();
    }, 150);
  });

  updateHome();
})();
