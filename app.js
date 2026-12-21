"use strict";

(() => {
  const STORAGE_KEY = "csaladiJatekok_v4";
  const PREVIOUS_KEYS = ["csaladiJatekok_v3", "csaladiJatekok_v2"];
  const $ = id => document.getElementById(id);

  function freshData() {
    return {
      users: [{ name: "Játékos 1", mahLevel: 1, solLevel: 1 }],
      active: 0
    };
  }

  function loadData() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);

      if (!raw) {
        for (const key of PREVIOUS_KEYS) {
          raw = localStorage.getItem(key);
          if (raw) break;
        }
      }

      const saved = JSON.parse(raw || "null");
      if (!saved || !Array.isArray(saved.users) || !saved.users.length) {
        return freshData();
      }

      saved.users = saved.users.map((user, i) => ({
        name: String(user.name || `Játékos ${i + 1}`).slice(0, 24),
        mahLevel: Math.max(1, Number(user.mahLevel) || 1),
        solLevel: Math.max(1, Number(user.solLevel) || 1)
      }));

      saved.active = Math.max(
        0,
        Math.min(Number(saved.active) || 0, saved.users.length - 1)
      );

      return saved;
    } catch {
      return freshData();
    }
  }

  const data = loadData();
  const player = () => data.users[data.active];
  const suits = ["♠", "♥", "♦", "♣"];

  let chosenGame = "mahjong";
  let mahTiles = [];
  let mahSelected = -1;
  let mahCols = 8;

  let stock = [];
  let waste = [];
  let foundations = [[], [], [], []];
  let tableau = [];
  let selected = null;
  let history = [];
  let lastTap = { key: "", time: 0 };
  let solitaireWon = false;

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Játék tárhely-hozzáférés nélkül is működik, csak nem ment.
    }
  }

  function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  function message(text) {
    $("gameMessage").textContent = text;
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
  }

  function updateUndoButton() {
    $("undoButton").disabled = history.length === 0;
  }

  function setGame(game) {
    chosenGame = game;
    document.querySelectorAll(".game-choice").forEach(button => {
      button.classList.toggle("selected", button.dataset.game === game);
    });
  }

  $("profileSelect").addEventListener("change", event => {
    data.active = Number(event.target.value);
    save();
    updateHome();
  });

  $("addProfile").addEventListener("click", () => {
    const name = prompt("Írd be a játékos nevét:");
    if (!name || !name.trim()) return;

    data.users.push({
      name: name.trim().slice(0, 24),
      mahLevel: 1,
      solLevel: 1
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
    button.addEventListener("click", () => setGame(button.dataset.game));
  });

  $("startGame").addEventListener("click", () => {
    $("homeScreen").hidden = true;
    $("gameScreen").hidden = false;

    if (chosenGame === "mahjong") startMahjong();
    else startSolitaire();
  });

  $("backHome").addEventListener("click", () => {
    $("gameScreen").hidden = true;
    $("homeScreen").hidden = false;
    updateHome();
  });

  $("newGame").addEventListener("click", () => {
    if (chosenGame === "mahjong") startMahjong();
    else startSolitaire();
  });

  $("extraAction").addEventListener("click", shuffleMahjongRemaining);
  $("undoButton").addEventListener("click", undoMove);
  $("autoButton").addEventListener("click", autoFinish);

  // ---------------- Mahjong ----------------

  function mahjongFaces(count) {
    const faces = [];

    for (let n = 1; n <= 9; n++) {
      faces.push(`${n}萬`, `${n}筒`, `${n}索`);
    }

    faces.push("東", "南", "西", "北", "中", "發", "白");
    faces.push("🌸", "🌼", "🌺", "🌻", "🍁", "🍂", "🎋", "🐉");

    while (faces.length < count) {
      faces.push(`花${faces.length + 1}`);
    }

    return faces.slice(0, count);
  }

  function startMahjong() {
    setGame("mahjong");
    $("mahjongGame").hidden = false;
    $("solitaireGame").hidden = true;
    $("gameTitle").textContent = "🀄 Egyszemélyes Mahjong";
    $("extraAction").hidden = false;
    $("extraAction").textContent = "Keverés";
    $("undoButton").hidden = true;
    $("autoButton").hidden = true;

    const level = player().mahLevel;
    const pairs = Math.min(18 + (level - 1) * 3, 42);
    mahCols = level < 3 ? 8 : 10;

    const faces = shuffle(mahjongFaces(pairs));
    const deck = [];

    for (const face of faces) deck.push(face, face);
    shuffle(deck);

    mahTiles = deck.map((face, index) => ({
      face,
      x: index % mahCols,
      y: Math.floor(index / mahCols),
      layer: 0,
      removed: false
    }));

    mahSelected = -1;
    $("gameLevel").textContent = `${player().name} · ${level}. szint`;
    message(`${pairs} pár · párosítsd az egyforma, szabad lapkákat.`);
    renderMahjong();
  }

  function mahjongFree(tile) {
    if (tile.removed) return false;

    const covered = mahTiles.some(other =>
      !other.removed &&
      other.layer > tile.layer &&
      other.x === tile.x &&
      other.y === tile.y
    );

    if (covered) return false;

    const left = mahTiles.some(other =>
      !other.removed &&
      other.layer === tile.layer &&
      other.y === tile.y &&
      other.x === tile.x - 1
    );

    const right = mahTiles.some(other =>
      !other.removed &&
      other.layer === tile.layer &&
      other.y === tile.y &&
      other.x === tile.x + 1
    );

    return !left || !right;
  }

  function renderMahjong() {
    const board = $("mahjongBoard");
    const small = innerWidth <= 650;
    const w = small ? 46 : 58;
    const h = small ? 58 : 72;
    const gx = w + 6;
    const gy = h + 9;
    const rows = Math.ceil(mahTiles.length / mahCols);

    board.style.width = `${mahCols * gx + 18}px`;
    board.style.height = `${rows * gy + 18}px`;
    board.innerHTML = "";

    mahTiles.forEach((tile, index) => {
      const button = document.createElement("button");
      button.className =
        "tile" +
        (mahjongFree(tile) ? "" : " blocked") +
        (mahSelected === index ? " selected" : "") +
        (tile.removed ? " removed" : "");

      button.textContent = tile.face;
      button.style.width = `${w}px`;
      button.style.height = `${h}px`;
      button.style.left = `${8 + tile.x * gx}px`;
      button.style.top = `${8 + tile.y * gy}px`;
      button.style.fontSize = small ? "19px" : "25px";
      button.addEventListener("click", () => pickMahjong(index));
      board.appendChild(button);
    });
  }

  function pickMahjong(index) {
    const tile = mahTiles[index];

    if (!mahjongFree(tile)) {
      message("Ez a lapka most nem szabad.");
      return;
    }

    if (mahSelected < 0) {
      mahSelected = index;
      renderMahjong();
      return;
    }

    if (mahSelected === index) {
      mahSelected = -1;
      renderMahjong();
      return;
    }

    const first = mahTiles[mahSelected];

    if (first.face !== tile.face) {
      mahSelected = index;
      message("Nem egyformák — válassz másik párt.");
      renderMahjong();
      return;
    }

    first.removed = true;
    tile.removed = true;
    mahSelected = -1;

    const left = mahTiles.filter(item => !item.removed).length;

    if (left === 0) {
      const done = player().mahLevel++;
      save();
      updateHome();
      $("gameLevel").textContent = `${player().name} · ${done}. szint kész`;
      message("Gratulálok! A következő szint feloldva. Indíts új pályát a folytatáshoz.");
    } else {
      message(`Szép! Még ${left} lapka van a táblán.`);
    }

    renderMahjong();
  }

  function shuffleMahjongRemaining() {
    if (chosenGame !== "mahjong") return;

    const remaining = mahTiles.filter(tile => !tile.removed);
    const faces = shuffle(remaining.map(tile => tile.face));
    remaining.forEach((tile, index) => tile.face = faces[index]);
    mahSelected = -1;
    renderMahjong();
    message("A megmaradt lapkák összekeverve.");
  }

  // ---------------- Solitaire ----------------

  function rankText(rank) {
    return rank === 1 ? "A" :
      rank === 11 ? "J" :
      rank === 12 ? "Q" :
      rank === 13 ? "K" : String(rank);
  }

  function red(card) {
    return card.suit === "♥" || card.suit === "♦";
  }

  function cardMarkup(card) {
    const face = card.rank >= 11;
    const label = rankText(card.rank);

    return `<span class="corner">${label}<br>${card.suit}</span>
      <span class="${face ? "face-mark" : "big-suit"}">${face ? label : card.suit}</span>
      <span class="corner bottom">${label}<br>${card.suit}</span>`;
  }

  function snapshot() {
    return JSON.stringify({
      stock, waste, foundations, tableau, selected, solitaireWon
    });
  }

  function remember() {
    history.push(snapshot());
    if (history.length > 100) history.shift();
    updateUndoButton();
  }

  function restoreSnapshot(raw) {
    const state = JSON.parse(raw);
    stock = state.stock;
    waste = state.waste;
    foundations = state.foundations;
    tableau = state.tableau;
    selected = state.selected;
    solitaireWon = state.solitaireWon;
  }

  function undoMove() {
    if (!history.length) return;

    restoreSnapshot(history.pop());
    lastTap = { key: "", time: 0 };
    renderSolitaire();
    updateUndoButton();
    message("Az előző lépést visszavontad.");
  }

  function startSolitaire() {
    setGame("solitaire");
    $("mahjongGame").hidden = true;
    $("solitaireGame").hidden = false;
    $("gameTitle").textContent = "🂡 Klondike Solitaire";
    $("extraAction").hidden = true;
    $("undoButton").hidden = false;
    $("autoButton").hidden = false;

    const deck = [];
    for (const suit of suits) {
      for (let rank = 1; rank <= 13; rank++) {
        deck.push({ suit, rank, faceUp: false });
      }
    }

    shuffle(deck);

    tableau = Array.from({ length: 7 }, (_, column) => {
      const pile = deck.splice(0, column + 1);
      pile.forEach((card, index) => card.faceUp = index === pile.length - 1);
      return pile;
    });

    stock = deck;
    waste = [];
    foundations = [[], [], [], []];
    selected = null;
    history = [];
    lastTap = { key: "", time: 0 };
    solitaireWon = false;

    const level = player().solLevel;
    $("gameLevel").textContent =
      `${player().name} · ${level}. szint · húzás ${level < 3 ? "1" : "3"} lap`;

    updateUndoButton();
    message("Jelölj ki egy lapot, majd válassz szabályos célhelyet.");
    renderSolitaire();
  }

  function createCardButton(card, extra, onClick) {
    const button = document.createElement("button");
    button.className = `card ${red(card) ? "red" : "black"} ${extra || ""}`;
    button.innerHTML = cardMarkup(card);
    button.addEventListener("click", onClick);
    return button;
  }

  function renderSolitaire() {
    const board = $("solitaireBoard");
    const css = getComputedStyle(board);
    const stepUp = parseFloat(css.getPropertyValue("--step-up")) || 34;
    const stepDown = parseFloat(css.getPropertyValue("--step-down")) || 21;
    board.innerHTML = "";

    const stockSlot = document.createElement("div");
    stockSlot.className = "pile stock";
    const stockButton = document.createElement("button");
    stockButton.className = `card ${stock.length ? "back" : ""}`;
    stockButton.innerHTML = stock.length
      ? '<span class="stock-label">✦</span>'
      : '<span class="stock-label">↻</span>';
    stockButton.setAttribute("aria-label", stock.length ? "Lap húzása" : "Pakli visszaforgatása");
    stockButton.addEventListener("click", drawStock);
    stockSlot.appendChild(stockButton);
    board.appendChild(stockSlot);

    const wasteSlot = document.createElement("div");
    wasteSlot.className = "pile waste";
    if (waste.length) {
      const card = waste[waste.length - 1];
      wasteSlot.appendChild(createCardButton(
        card,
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
          "",
          event => {
            event.stopPropagation();
            moveToFoundation(index);
          }
        ));
      } else {
        slot.textContent = suits[index];
      }

      slot.addEventListener("click", () => moveToFoundation(index));
      board.appendChild(slot);
    });

    tableau.forEach((pile, column) => {
      const holder = document.createElement("div");
      holder.className = "pile tableau";
      if (!pile.length && selected) holder.classList.add("empty-target");

      const visibleHeight = pile.length
        ? 12 + pile.reduce((sum, card) => sum + (card.faceUp ? stepUp : stepDown), 0)
        : 390;
      holder.style.height = `${Math.max(390, visibleHeight)}px`;

      holder.addEventListener("click", event => {
        if (event.target === holder) moveToTableau(column);
      });

      pile.forEach((card, index) => {
        const button = document.createElement("button");
        button.className = "card";

        if (card.faceUp) {
          button.classList.add(red(card) ? "red" : "black");
          button.innerHTML = cardMarkup(card);
        } else {
          button.classList.add("back");
          button.innerHTML = '<span class="stock-label">✦</span>';
        }

        button.style.top = `${3 + pile.slice(0, index).reduce(
          (sum, previous) => sum + (previous.faceUp ? stepUp : stepDown), 0
        )}px`;

        if (
          selected?.type === "tableau" &&
          selected.column === column &&
          index >= selected.index
        ) {
          button.classList.add("selected");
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
      });

      board.appendChild(holder);
    });

    updateUndoButton();
  }

  function drawStock() {
    remember();

    if (!stock.length) {
      if (!waste.length) {
        history.pop();
        updateUndoButton();
        return;
      }

      stock = waste.reverse().map(card => ({ ...card, faceUp: false }));
      waste = [];
      selected = null;
      lastTap = { key: "", time: 0 };
      renderSolitaire();
      message("A dobópaklit visszaforgattad.");
      return;
    }

    const drawCount = player().solLevel < 3 ? 1 : 3;

    for (let i = 0; i < drawCount && stock.length; i++) {
      const card = stock.pop();
      card.faceUp = true;
      waste.push(card);
    }

    selected = null;
    lastTap = { key: "", time: 0 };
    renderSolitaire();
    message("Lap húzva a dobópaklira.");
  }

  function flipTop(column) {
    const pile = tableau[column];
    if (!pile.length || pile[pile.length - 1].faceUp) return;

    remember();
    pile[pile.length - 1].faceUp = true;
    renderSolitaire();
    message("A lapot felfordítottad.");
  }

  function selectedCards() {
    if (!selected) return [];

    if (selected.type === "waste") {
      return waste.length ? [waste[waste.length - 1]] : [];
    }

    return tableau[selected.column].slice(selected.index);
  }

  function removeSelected() {
    if (!selected) return [];

    if (selected.type === "waste") {
      const card = waste.pop();
      return card ? [card] : [];
    }

    const pile = tableau[selected.column];
    const moved = pile.splice(selected.index);

    if (pile.length && !pile[pile.length - 1].faceUp) {
      pile[pile.length - 1].faceUp = true;
    }

    return moved;
  }

  function canMoveToTableau(column) {
    if (!selected) return false;

    const moving = selectedCards();
    if (!moving.length) return false;

    if (selected.type === "tableau" && selected.column === column) return false;

    const first = moving[0];
    const destination = tableau[column];

    if (!destination.length) return first.rank === 13;

    const top = destination[destination.length - 1];

    return top.faceUp &&
      red(top) !== red(first) &&
      top.rank === first.rank + 1;
  }

  function moveToTableau(column) {
    if (!selected) return false;

    if (!canMoveToTableau(column)) {
      message("Ide váltakozó színű, eggyel kisebb lap vagy király kerülhet.");
      return false;
    }

    remember();
    const moved = removeSelected();
    tableau[column].push(...moved);
    selected = null;
    lastTap = { key: "", time: 0 };
    renderSolitaire();
    message("Sikeres lépés.");
    return true;
  }

  function moveToFoundation(index) {
    if (!selected) return false;

    const cards = selectedCards();
    if (cards.length !== 1) {
      message("Célkupacra egyszerre csak egy lap tehető.");
      return false;
    }

    const card = cards[0];
    const pile = foundations[index];
    const top = pile[pile.length - 1];

    const valid = top
      ? top.suit === card.suit && card.rank === top.rank + 1
      : card.rank === 1;

    if (!valid) {
      message("Az üres célkupacra ász kerülhet, utána azonos színben növekvő sorrend.");
      return false;
    }

    remember();
    foundations[index].push(removeSelected()[0]);
    selected = null;
    lastTap = { key: "", time: 0 };
    renderSolitaire();
    message("A lap a célkupacra került.");
    checkWin();
    return true;
  }

  function tapWaste() {
    const double = detectDouble("waste");

    if (double) {
      if (!selected || selected.type !== "waste") selected = { type: "waste" };
      if (!autoMoveSelected()) renderSolitaire();
      return;
    }

    if (selected?.type === "waste") selected = null;
    else selected = { type: "waste" };

    renderSolitaire();
  }

  function tapTableau(column, index) {
    const key = `tableau-${column}-${index}`;

    if (detectDouble(key)) {
      if (
        selected?.type !== "tableau" ||
        selected.column !== column ||
        selected.index !== index
      ) {
        selected = { type: "tableau", column, index };
      }
      if (!autoMoveSelected()) renderSolitaire();
      return;
    }

    // Ha van kijelölt lap és erre a céloszlop tetejére koppintottak,
    // előbb megpróbáljuk a kijelölt lapot oda mozgatni.
    if (selected && index === tableau[column].length - 1) {
      if (selected.type === "tableau" && selected.column === column) {
        selected = null;
        renderSolitaire();
        return;
      }

      if (moveToTableau(column)) return;
    }

    selected = { type: "tableau", column, index };
    renderSolitaire();
  }

  function detectDouble(key) {
    const now = Date.now();
    const double = lastTap.key === key && now - lastTap.time < 500;
    lastTap = { key, time: now };
    return double;
  }

  function autoMoveSelected() {
    if (!selected) {
      message("Előbb válassz ki egy lapot.");
      return false;
    }

    const cards = selectedCards();
    if (cards.length !== 1) {
      message("Lapcsoportot nem lehet automatikusan áthelyezni.");
      return false;
    }

    const card = cards[0];

    const foundationIndex = foundations.findIndex(pile => {
      if (!pile.length) return card.rank === 1;
      const top = pile[pile.length - 1];
      return top.suit === card.suit && card.rank === top.rank + 1;
    });

    if (foundationIndex !== -1) return moveToFoundation(foundationIndex);

    const column = tableau.findIndex((pile, index) => {
      if (selected.type === "tableau" && selected.column === index) return false;
      if (!pile.length) return card.rank === 13;

      const top = pile[pile.length - 1];
      return top.faceUp && red(top) !== red(card) && top.rank === card.rank + 1;
    });

    if (column !== -1) return moveToTableau(column);

    message("Most nincs szabályos hely, ahová ez a lap áttehető.");
    return false;
  }

  function autoFinish() {
    if (stock.length > 0) {
      message("Automatikus befejezéshez előbb ürítsd ki a húzópaklit.");
      return;
    }

    if (tableau.some(pile => pile.some(card => !card.faceUp))) {
      message("Automatikus befejezéshez előbb fordítsd fel az oszlopok rejtett lapjait.");
      return;
    }

    const before = snapshot();
    let movedAny = true;
    let safety = 0;

    while (movedAny && safety < 200) {
      movedAny = false;
      safety++;

      // A dobópakli legfelső lapja.
      if (waste.length) {
        const card = waste[waste.length - 1];
        const f = foundations.findIndex(pile => {
          if (!pile.length) return card.rank === 1;
          const top = pile[pile.length - 1];
          return top.suit === card.suit && card.rank === top.rank + 1;
        });

        if (f !== -1) {
          foundations[f].push(waste.pop());
          movedAny = true;
          continue;
        }
      }

      // Minden oszlop legfelső lapja.
      for (let column = 0; column < tableau.length; column++) {
        const pile = tableau[column];
        if (!pile.length) continue;

        const card = pile[pile.length - 1];
        const f = foundations.findIndex(foundation => {
          if (!foundation.length) return card.rank === 1;
          const top = foundation[foundation.length - 1];
          return top.suit === card.suit && card.rank === top.rank + 1;
        });

        if (f !== -1) {
          foundations[f].push(pile.pop());
          movedAny = true;
          break;
        }
      }
    }

    if (snapshot() === before) {
      message("Nincs most automatikusan elvégezhető célkupac-lépés.");
      return;
    }

    rememberSnapshot(before);
    selected = null;
    renderSolitaire();
    checkWin();

    if (!solitaireWon) {
      message("A lehetséges célkupac-lapokat automatikusan feltettem.");
    }
  }

  function rememberSnapshot(raw) {
    history.push(raw);
    if (history.length > 100) history.shift();
    updateUndoButton();
  }

  function checkWin() {
    if (solitaireWon) return;

    const total = foundations.reduce((sum, pile) => sum + pile.length, 0);
    if (total !== 52) return;

    solitaireWon = true;
    const completed = player().solLevel++;
    save();
    updateHome();
    $("gameLevel").textContent = `${player().name} · ${completed}. szint kész`;
    message("Kész a feladat — gratulálok! Minden lap a helyére került.");
  }

  window.addEventListener("resize", () => {
    if (!$("gameScreen").hidden && chosenGame === "mahjong") renderMahjong();
  });

  updateHome();
})();
