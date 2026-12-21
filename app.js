"use strict";

(() => {
  const STORAGE_KEY = "csaladiJatekok_v7";
  const OLD_KEYS = [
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
      users: [{ name: "Játékos 1", mahLevel: 1, solLevel: 1 }],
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
        solLevel: Math.max(1, Number(user.solLevel) || 1)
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
    if (messageTimer) {
      clearTimeout(messageTimer);
      messageTimer = null;
    }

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
  }

  function chooseGame(game) {
    chosenGame = game;

    document.querySelectorAll(".game-choice").forEach(button => {
      button.classList.toggle("selected", button.dataset.game === game);
    });
  }

  function updateUndoButton() {
    const button = $("undoButton");
    button.disabled = history.length === 0;
    button.setAttribute(
      "aria-label",
      history.length ? "Visszavonás" : "Nincs visszavonható lépés"
    );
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
    button.addEventListener("click", () => chooseGame(button.dataset.game));
  });

  $("startGame").addEventListener("click", () => {
    $("homeScreen").hidden = true;
    $("gameScreen").hidden = false;

    if (chosenGame === "mahjong") {
      startMahjong();
    } else {
      startSolitaire();
    }
  });

  $("backHome").addEventListener("click", () => {
    $("gameScreen").hidden = true;
    $("homeScreen").hidden = false;
    clearMessage();
    updateHome();
  });

  $("newGame").addEventListener("click", () => {
    if (chosenGame === "mahjong") {
      startMahjong();
    } else {
      startSolitaire();
    }
  });

  $("extraAction").addEventListener("click", shuffleMahjongRemaining);
  $("undoButton").addEventListener("click", undoMove);
  $("autoButton").addEventListener("click", autoFinish);

  // ---------------- Mahjong ----------------

  function makeMahjongFaces(count) {
    const faces = [];

    for (let number = 1; number <= 9; number++) {
      faces.push(`${number}萬`, `${number}筒`, `${number}索`);
    }

    faces.push("東", "南", "西", "北", "中", "發", "白");
    faces.push("🌸", "🌼", "🌺", "🌻", "🍁", "🍂", "🎋", "🐉");

    return faces.slice(0, count);
  }

  function startMahjong() {
    chooseGame("mahjong");
    $("mahjongGame").hidden = false;
    $("solitaireGame").hidden = true;
    $("gameTitle").textContent = "🀄 Mahjong";
    $("extraAction").hidden = false;
    $("extraAction").innerHTML =
      '<span class="button-icon">⤨</span><span class="button-label"> Keverés</span>';
    $("extraAction").setAttribute("aria-label", "Keverés");
    $("undoButton").hidden = true;
    $("autoButton").hidden = true;
    clearMessage();

    const level = player().mahLevel;
    const pairCount = Math.min(18 + (level - 1) * 3, 42);
    mahCols = level < 3 ? 8 : 10;

    const faces = shuffle(makeMahjongFaces(pairCount));
    const deck = [];

    for (const face of faces) {
      deck.push(face, face);
    }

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
    const tileW = small ? 46 : 58;
    const tileH = small ? 58 : 72;
    const gapX = tileW + 6;
    const gapY = tileH + 9;
    const rows = Math.ceil(mahTiles.length / mahCols);

    board.style.width = `${mahCols * gapX + 18}px`;
    board.style.height = `${rows * gapY + 18}px`;
    board.innerHTML = "";

    mahTiles.forEach((tile, index) => {
      const button = document.createElement("button");

      button.className =
        "tile" +
        (mahjongFree(tile) ? "" : " blocked") +
        (mahSelected === index ? " selected" : "") +
        (tile.removed ? " removed" : "");

      button.textContent = tile.face;
      button.style.width = `${tileW}px`;
      button.style.height = `${tileH}px`;
      button.style.left = `${8 + tile.x * gapX}px`;
      button.style.top = `${8 + tile.y * gapY}px`;
      button.style.fontSize = small ? "19px" : "25px";
      button.addEventListener("click", () => pickMahjong(index));

      board.appendChild(button);
    });
  }

  function pickMahjong(index) {
    const tile = mahTiles[index];

    if (!mahjongFree(tile)) {
      showMessage("Ez a lapka most nem szabad.");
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
      renderMahjong();
      showMessage("Nem egyformák — válassz másik párt.");
      return;
    }

    first.removed = true;
    tile.removed = true;
    mahSelected = -1;

    const remaining = mahTiles.filter(item => !item.removed).length;

    if (remaining === 0) {
      const completed = player().mahLevel;
      player().mahLevel++;
      save();
      updateHome();
      $("gameLevel").textContent = `${player().name} · ${completed}. szint kész`;
      showMessage("Gratulálok! A következő szint feloldva.", 5000);
    } else {
      showMessage(`Szép! Még ${remaining} lapka van.`);
    }

    renderMahjong();
  }

  function shuffleMahjongRemaining() {
    if (chosenGame !== "mahjong") return;

    const remaining = mahTiles.filter(tile => !tile.removed);
    const faces = shuffle(remaining.map(tile => tile.face));

    remaining.forEach((tile, index) => {
      tile.face = faces[index];
    });

    mahSelected = -1;
    renderMahjong();
    showMessage("A megmaradt lapkákat összekevertem.");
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
    const centerMarkup = faceCard
      ? `<span class="face-rank">${rankLabel(card.rank)}</span>
         <span class="face-suit">${card.suit}</span>`
      : `<span class="big-suit">${card.suit}</span>`;

    return `
      <span class="corner">${rankLabel(card.rank)}<br>${card.suit}</span>
      <span class="card-center">${centerMarkup}</span>
      <span class="corner bottom">${rankLabel(card.rank)}<br>${card.suit}</span>
    `;
  }

  function snapshot() {
    return JSON.stringify({
      stock,
      waste,
      foundations,
      tableau,
      selected,
      solitaireWon
    });
  }

  function restoreSnapshot(saved) {
    stock = saved.stock;
    waste = saved.waste;
    foundations = saved.foundations;
    tableau = saved.tableau;
    selected = saved.selected;
    solitaireWon = saved.solitaireWon;
  }

  function recordUndo() {
    history.push(snapshot());

    if (history.length > 100) {
      history.shift();
    }

    updateUndoButton();
  }

  function undoMove() {
    if (!history.length) return;

    const previous = JSON.parse(history.pop());
    restoreSnapshot(previous);
    lastTap = { key: "", time: 0 };

    // A visszavonás nem jelenít meg külön üzenetet.
    clearMessage();
    renderSolitaire();
  }

  function startSolitaire() {
    chooseGame("solitaire");
    $("mahjongGame").hidden = true;
    $("solitaireGame").hidden = false;
    $("gameTitle").textContent = "Klondike";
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

    stock = deck;
    waste = [];
    foundations = [[], [], [], []];
    selected = null;
    history = [];
    lastTap = { key: "", time: 0 };
    solitaireWon = false;

    const level = player().solLevel;
    $("gameLevel").textContent =
      `${player().name} · ${level}. szint · húzás ${level < 3 ? "1" : "3"}`;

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
    const stepUp = parseFloat(style.getPropertyValue("--step-up")) || 40;
    const stepDown = parseFloat(style.getPropertyValue("--step-down")) || 25;
    const cardHeight = parseFloat(style.getPropertyValue("--card-h")) || 142;

    board.innerHTML = "";

    // Húzópakli
    const stockSlot = document.createElement("div");
    stockSlot.className = "pile stock";

    const stockButton = document.createElement("button");
    stockButton.className = `card ${stock.length ? "back" : ""}`;
    stockButton.innerHTML = stock.length
      ? '<span class="stock-label">✦</span>'
      : '<span class="stock-label">↻</span>';
    stockButton.setAttribute(
      "aria-label",
      stock.length ? "Lap húzása" : "Pakli visszaforgatása"
    );
    stockButton.addEventListener("click", drawStock);
    stockSlot.appendChild(stockButton);
    board.appendChild(stockSlot);

    // Dobópakli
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

    // Célkupacok: a felső lap most kijelölhető és visszavihető az oszlopokba.
    foundations.forEach((pile, index) => {
      const slot = document.createElement("div");
      slot.className = "pile foundation";

      if (pile.length) {
        const topCard = pile[pile.length - 1];
        const isSelected =
          selected?.type === "foundation" &&
          selected.index === index;

        slot.appendChild(createCardButton(
          topCard,
          isSelected ? "selected" : "",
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

    // Hét leosztási oszlop
    tableau.forEach((pile, column) => {
      const holder = document.createElement("div");
      holder.className = "pile tableau";

      if (!pile.length && selected) {
        holder.classList.add("empty-target");
      }

      const stackHeight = pile.length
        ? cardHeight + pile.reduce(
            (sum, card) => sum + (card.faceUp ? stepUp : stepDown),
            0
          ) + 12
        : cardHeight + 12;

      holder.style.height = `${stackHeight}px`;

      holder.addEventListener("click", event => {
        if (event.target === holder) {
          moveToTableau(column);
        }
      });

      let top = 3;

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
          button.style.zIndex = String(index + 100);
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

    updateUndoButton();
  }

  function drawStock() {
    if (!stock.length && !waste.length) return;

    recordUndo();

    if (!stock.length) {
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

    const count = player().solLevel < 3 ? 1 : 3;

    for (let i = 0; i < count && stock.length; i++) {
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

    if (!pile.length || pile[pile.length - 1].faceUp) {
      return;
    }

    recordUndo();
    pile[pile.length - 1].faceUp = true;
    renderSolitaire();
  }

  function selectedCards() {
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

  function removeSelected() {
    if (!selected) return [];

    if (selected.type === "waste") {
      const card = waste.pop();
      return card ? [card] : [];
    }

    if (selected.type === "foundation") {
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

    const cards = selectedCards();

    if (!cards.length || cards.some(card => !card.faceUp)) {
      return false;
    }

    if (
      selected.type === "tableau" &&
      selected.column === column
    ) {
      return false;
    }

    const first = cards[0];
    const destination = tableau[column];

    // Üres oszlopba csak király tehető.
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

    recordUndo();

    const movedCards = removeSelected();
    tableau[column].push(...movedCards);
    selected = null;
    lastTap = { key: "", time: 0 };

    clearMessage();
    renderSolitaire();
    return true;
  }

  function canMoveToFoundation(index, card) {
    const pile = foundations[index];
    const top = pile[pile.length - 1];

    if (!top) {
      return card.rank === 1;
    }

    return top.suit === card.suit &&
      card.rank === top.rank + 1;
  }

  function moveToFoundation(index) {
    if (!selected) return false;

    const cards = selectedCards();

    if (cards.length !== 1) {
      showMessage("Célkupacra egyszerre csak egy lap tehető.");
      return false;
    }

    const card = cards[0];

    if (!canMoveToFoundation(index, card)) {
      showMessage("Az üres célkupacra ász kerül; utána azonos színben növekvő sorrend.");
      return false;
    }

    recordUndo();
    foundations[index].push(removeSelected()[0]);
    selected = null;
    lastTap = { key: "", time: 0 };

    clearMessage();
    renderSolitaire();
    checkWin();
    return true;
  }

  function tapFoundation(index) {
    const sameFoundationSelected =
      selected?.type === "foundation" &&
      selected.index === index;

    if (sameFoundationSelected) {
      selected = null;
      renderSolitaire();
      return;
    }

    /*
     * Ha másik forrás van kijelölve, a célkupacra koppintás
     * megpróbálja oda tenni a kijelölt lapot.
     */
    if (selected) {
      const cards = selectedCards();

      if (
        cards.length === 1 &&
        canMoveToFoundation(index, cards[0])
      ) {
        moveToFoundation(index);
        return;
      }

      /*
       * Ha nem volt szabályos célkupac-lépés, az aktuális
       * kijelölés megmarad; az üzenet nem törli a forrást.
       */
      showMessage("Ez a lap nem tehető erre a célkupacra.");
      return;
    }

    // Kijelölés nélkül a célkupac legfelső lapja lesz a forrás.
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

      if (!autoMoveSelected()) {
        renderSolitaire();
      }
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

      if (!autoMoveSelected()) {
        renderSolitaire();
      }
      return;
    }

    if (selected) {
      if (
        selected.type === "tableau" &&
        selected.column === column
      ) {
        if (index >= selected.index) {
          selected = { type: "tableau", column, index };
          renderSolitaire();
          return;
        }
      } else if (index === tableau[column].length - 1) {
        // Ez az ág a foundationből kijelölt lapra is érvényes.
        if (moveToTableau(column)) return;

        renderSolitaire();
        return;
      }
    }

    selected = { type: "tableau", column, index };
    renderSolitaire();
  }

  function autoMoveSelected() {
    if (!selected) {
      showMessage("Előbb válassz ki egy lapot vagy lapcsoportot.");
      return false;
    }

    const cards = selectedCards();

    if (!cards.length || cards.some(card => !card.faceUp)) {
      showMessage("Ez a kijelölés nem mozgatható.");
      return false;
    }

    const isGroup = cards.length > 1;

    // Egyetlen lap először megpróbál a megfelelő célkupacra kerülni.
    if (!isGroup) {
      const card = cards[0];
      const foundationIndex = foundations.findIndex((pile, index) =>
        canMoveToFoundation(index, card)
      );

      if (foundationIndex !== -1) {
        return moveToFoundation(foundationIndex);
      }
    }

    // Egy lap vagy lapcsoport megfelelő oszlopának keresése.
    const first = cards[0];

    const targetColumn = tableau.findIndex((pile, index) => {
      if (
        selected.type === "tableau" &&
        selected.column === index
      ) {
        return false;
      }

      if (!pile.length) {
        return first.rank === 13;
      }

      const top = pile[pile.length - 1];

      return top.faceUp &&
        isRed(top) !== isRed(first) &&
        top.rank === first.rank + 1;
    });

    if (targetColumn !== -1) {
      return moveToTableau(targetColumn);
    }

    showMessage(
      isGroup
        ? "Ehhez a lapcsoporthoz most nincs szabályos céloszlop."
        : "Most nincs szabályos hely, ahová ez a lap áttehető."
    );

    return false;
  }

  function autoFinish() {
    if (tableau.some(pile => pile.some(card => !card.faceUp))) {
      showMessage("Előbb fordítsd fel az oszlopokban maradt lapokat.");
      return;
    }

    const before = JSON.parse(snapshot());
    let movedToFoundation = false;
    let recycled = false;
    let safety = 0;

    while (safety < 400) {
      safety++;
      let madeMove = false;

      if (waste.length) {
        const card = waste[waste.length - 1];
        const index = foundations.findIndex((pile, i) =>
          canMoveToFoundation(i, card)
        );

        if (index !== -1) {
          foundations[index].push(waste.pop());
          madeMove = true;
          movedToFoundation = true;
        }
      }

      if (!madeMove) {
        for (let column = 0; column < tableau.length; column++) {
          const pile = tableau[column];
          if (!pile.length) continue;

          const card = pile[pile.length - 1];
          const index = foundations.findIndex((foundation, i) =>
            canMoveToFoundation(i, card)
          );

          if (index !== -1) {
            foundations[index].push(pile.pop());
            madeMove = true;
            movedToFoundation = true;
            break;
          }
        }
      }

      if (madeMove) continue;

      if (stock.length) {
        const count = player().solLevel < 3 ? 1 : 3;

        for (let i = 0; i < count && stock.length; i++) {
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

    if (!movedToFoundation) {
      restoreSnapshot(before);
      renderSolitaire();
      showMessage("Most nincs automatikusan befejezhető lépés.");
      return;
    }

    history.push(JSON.stringify(before));

    if (history.length > 100) {
      history.shift();
    }

    selected = null;
    lastTap = { key: "", time: 0 };
    clearMessage();
    renderSolitaire();
    checkWin();
  }

  function checkWin() {
    if (solitaireWon) return;

    const total = foundations.reduce(
      (sum, pile) => sum + pile.length,
      0
    );

    if (total !== 52) return;

    solitaireWon = true;

    const completedLevel = player().solLevel;
    player().solLevel++;

    save();
    updateHome();

    $("gameLevel").textContent =
      `${player().name} · ${completedLevel}. szint kész`;

    showMessage(
      "Kész a feladat — gratulálok! Minden lap a helyére került.",
      6000
    );
  }

  window.addEventListener("resize", () => {
    if (!$("gameScreen").hidden && chosenGame === "mahjong") {
      renderMahjong();
    }
  });

  updateHome();
})();
