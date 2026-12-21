"use strict";

(() => {
  const STORAGE_KEY = "csaladiJatekok_v3";
  const OLD_STORAGE_KEY = "csaladiJatekok_v2";

  const $ = id => document.getElementById(id);

  function defaultData() {
    return {
      users: [{ name: "Játékos 1", mahLevel: 1, solLevel: 1 }],
      active: 0
    };
  }

  function loadData() {
    try {
      const current = localStorage.getItem(STORAGE_KEY);
      const old = localStorage.getItem(OLD_STORAGE_KEY);
      const saved = JSON.parse(current || old || "null");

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
  let lastTap = { key: "", time: 0 };
  let solitaireWon = false;

  const suits = ["♠", "♥", "♦", "♣"];

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // A játék tárhely-hozzáférés nélkül is elindul,
      // de a profilok és a haladás nem mentődnek el.
    }
  }

  function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  function setMessage(text) {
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
    $("mahHomeLevel").textContent = `Mahjong • ${player().mahLevel}. szint`;
    $("solHomeLevel").textContent = `Solitaire • ${player().solLevel}. szint`;
  }

  function setChosenGame(game) {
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

    if (!confirm(`Biztosan törlöd ezt a profilt: ${player().name}?`)) {
      return;
    }

    data.users.splice(data.active, 1);
    data.active = Math.max(0, data.active - 1);
    save();
    updateHome();
  });

  document.querySelectorAll(".game-choice").forEach(button => {
    button.addEventListener("click", () => {
      setChosenGame(button.dataset.game);
    });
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
    updateHome();
  });

  $("newGame").addEventListener("click", () => {
    if (chosenGame === "mahjong") {
      startMahjong();
    } else {
      startSolitaire();
    }
  });

  $("extraAction").addEventListener("click", () => {
    if (chosenGame === "mahjong") {
      shuffleMahjongRemaining();
    }
  });

  // ---------------- Mahjong Solitaire ----------------

  function makeMahjongFaces(pairCount) {
    const faces = [];

    for (let number = 1; number <= 9; number++) {
      faces.push(`${number}萬`, `${number}筒`, `${number}索`);
    }

    faces.push("東", "南", "西", "北", "中", "發", "白");
    faces.push("🌸", "🌼", "🌺", "🌻", "🍁", "🍂", "🎋", "🐉");

    return faces.slice(0, pairCount);
  }

  function startMahjong() {
    chosenGame = "mahjong";
    $("mahjongGame").hidden = false;
    $("solitaireGame").hidden = true;
    $("gameTitle").textContent = "🀄 Egyszemélyes Mahjong";
    $("extraAction").hidden = false;
    $("extraAction").textContent = "Keverés";

    const level = player().mahLevel;
    const pairCount = Math.min(18 + (level - 1) * 3, 42);
    mahCols = level < 3 ? 8 : 10;

    const faces = shuffle(makeMahjongFaces(pairCount));
    const tiles = [];

    for (let index = 0; index < pairCount; index++) {
      tiles.push(faces[index], faces[index]);
    }

    shuffle(tiles);

    mahTiles = tiles.map((face, index) => ({
      face,
      x: index % mahCols,
      y: Math.floor(index / mahCols),
      layer: 0,
      removed: false
    }));

    mahSelected = -1;

    $("gameLevel").textContent = `${player().name} · ${level}. szint`;
    setMessage(`${pairCount} pár · párosítsd az egyforma, szabad lapkákat.`);
    renderMahjong();
  }

  function isMahjongFree(tile) {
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
    const small = window.innerWidth <= 650;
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
        (isMahjongFree(tile) ? "" : " blocked") +
        (mahSelected === index ? " selected" : "") +
        (tile.removed ? " removed" : "");

      button.textContent = tile.face;
      button.style.width = `${tileW}px`;
      button.style.height = `${tileH}px`;
      button.style.left = `${8 + tile.x * gapX}px`;
      button.style.top = `${8 + tile.y * gapY}px`;
      button.style.fontSize =
        tile.face.length > 1
          ? (small ? "16px" : "20px")
          : (small ? "24px" : "30px");
      button.style.zIndex = String(tile.layer + 1);
      button.setAttribute("aria-label", `Mahjong lapka ${tile.face}`);
      button.addEventListener("click", () => selectMahjong(index));

      board.appendChild(button);
    });
  }

  function selectMahjong(index) {
    const tile = mahTiles[index];

    if (!isMahjongFree(tile)) {
      setMessage("Ez a lapka nem szabad: próbálj egy szélső lapkával.");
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
      setMessage("Nem egyformák — válassz másik párt.");
      renderMahjong();
      return;
    }

    first.removed = true;
    tile.removed = true;
    mahSelected = -1;

    const remaining = mahTiles.filter(item => !item.removed).length;

    if (remaining === 0) {
      const finishedLevel = player().mahLevel;
      player().mahLevel++;
      save();
      updateHome();

      $("gameLevel").textContent =
        `${player().name} · ${finishedLevel}. szint kész`;

      setMessage("Ügyes! A következő szint feloldva. Indíts új pályát a folytatáshoz.");
    } else {
      setMessage(`Szép! Még ${remaining} lapka van a táblán.`);
    }

    renderMahjong();
  }

  function shuffleMahjongRemaining() {
    const remaining = mahTiles.filter(tile => !tile.removed);
    const faces = shuffle(remaining.map(tile => tile.face));

    remaining.forEach((tile, index) => {
      tile.face = faces[index];
    });

    mahSelected = -1;
    renderMahjong();
    setMessage("A megmaradt lapkák összekeverve.");
  }

  // ---------------- Klondike Solitaire ----------------

  function rankSymbol(rank) {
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
    const rank = rankSymbol(card.rank);
    const faceCard = card.rank >= 11;

    return `
      <span class="corner">${rank}<br>${card.suit}</span>
      <span class="${faceCard ? "face-mark" : "big-suit"}">${faceCard ? rank : card.suit}</span>
      <span class="corner bottom">${rank}<br>${card.suit}</span>
    `;
  }

  function startSolitaire() {
    chosenGame = "solitaire";
    $("mahjongGame").hidden = true;
    $("solitaireGame").hidden = false;
    $("gameTitle").textContent = "🂡 Klondike Solitaire";
    $("extraAction").hidden = true;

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
    lastTap = { key: "", time: 0 };
    solitaireWon = false;

    const level = player().solLevel;
    $("gameLevel").textContent =
      `${player().name} · ${level}. szint · húzás ${level < 3 ? "1" : "3"} lap`;

    setMessage("Válassz lapot, húzz a pakliból, vagy koppints kétszer egy lapra.");
    renderSolitaire();
  }

  function makeCardButton(card, extraClass, onClick) {
    const button = document.createElement("button");
    button.className =
      `card ${isRed(card) ? "red" : "black"} ${extraClass || ""}`;
    button.innerHTML = cardMarkup(card);
    button.addEventListener("click", onClick);
    return button;
  }

  function renderSolitaire() {
    const board = $("solitaireBoard");
    board.innerHTML = "";

    // Húzópakli
    const stockPile = document.createElement("div");
    stockPile.className = "pile stock";

    const stockButton = document.createElement("button");
    stockButton.className = `card ${stock.length ? "back" : ""}`;
    stockButton.setAttribute(
      "aria-label",
      stock.length ? "Lap húzása" : "Dobópakli visszaforgatása"
    );
    stockButton.innerHTML = stock.length
      ? '<span class="stock-label">✦</span>'
      : '<span class="stock-label">↻</span>';
    stockButton.addEventListener("click", drawStock);
    stockPile.appendChild(stockButton);
    board.appendChild(stockPile);

    // Dobópakli
    const wastePile = document.createElement("div");
    wastePile.className = "pile waste";

    if (waste.length) {
      const card = waste[waste.length - 1];
      const button = makeCardButton(
        card,
        selected && selected.type === "waste" ? "selected" : "",
        event => {
          event.stopPropagation();
          handleWasteTap();
        }
      );
      wastePile.appendChild(button);
    }

    board.appendChild(wastePile);

    // Üres hely a két pakli között
    board.appendChild(document.createElement("div"));

    // Négy célkupac
    foundations.forEach((pile, index) => {
      const holder = document.createElement("div");
      holder.className = "pile foundation";
      holder.setAttribute("aria-label", "Célkupac");

      if (pile.length) {
        const card = pile[pile.length - 1];
        const button = makeCardButton(card, "", event => {
          event.stopPropagation();
          tryMoveToFoundation(index);
        });
        holder.appendChild(button);
      } else {
        holder.textContent = suits[index];
      }

      holder.addEventListener("click", () => tryMoveToFoundation(index));
      board.appendChild(holder);
    });

    // Hét oszlop
    tableau.forEach((pile, column) => {
      const holder = document.createElement("div");
      holder.className = "pile tableau";

      if (!pile.length && selected) {
        holder.classList.add("empty-target");
      }

      holder.addEventListener("click", event => {
        if (event.target === holder) {
          tryMoveToTableau(column);
        }
      });

      pile.forEach((card, index) => {
        const button = document.createElement("button");
        button.className = "card";

        if (!card.faceUp) {
          button.classList.add("back");
          button.innerHTML = '<span class="stock-label">✦</span>';
        } else {
          button.classList.add(isRed(card) ? "red" : "black");
          button.innerHTML = cardMarkup(card);
        }

        button.style.top =
          `${3 + index * (card.faceUp ? 31 : 18)}px`;

        if (
          selected &&
          selected.type === "tableau" &&
          selected.column === column &&
          index >= selected.index
        ) {
          button.classList.add("selected");
        }

        button.addEventListener("click", event => {
          event.stopPropagation();

          if (!card.faceUp) {
            flipTopCard(column);
            return;
          }

          handleTableauTap(column, index);
        });

        holder.appendChild(button);
      });

      board.appendChild(holder);
    });
  }

  function drawStock() {
    if (!stock.length) {
      if (!waste.length) return;

      stock = waste.reverse().map(card => ({
        ...card,
        faceUp: false
      }));

      waste = [];
      selected = null;
      lastTap = { key: "", time: 0 };
      renderSolitaire();
      setMessage("A dobópaklit visszaforgattad.");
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
    setMessage("Lap húzva a dobópaklira.");
  }

  function flipTopCard(column) {
    const pile = tableau[column];

    if (pile.length && !pile[pile.length - 1].faceUp) {
      pile[pile.length - 1].faceUp = true;
      renderSolitaire();
      setMessage("A lapot felfordítottad.");
    }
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

  function isDoubleTap(key) {
    const now = Date.now();
    const isDouble = lastTap.key === key && now - lastTap.time < 450;

    lastTap = { key, time: now };
    return isDouble;
  }

  function handleWasteTap() {
    if (isDoubleTap("waste")) {
      if (!selected || selected.type !== "waste") {
        selected = { type: "waste" };
      }

      autoMoveSelected();
      return;
    }

    if (selected && selected.type === "waste") {
      selected = null;
    } else {
      selected = { type: "waste" };
    }

    renderSolitaire();
  }

  function handleTableauTap(column, index) {
    const key = `tableau-${column}-${index}`;

    if (isDoubleTap(key)) {
      if (
        !selected ||
        selected.type !== "tableau" ||
        selected.column !== column ||
        selected.index !== index
      ) {
        selected = { type: "tableau", column, index };
      }

      autoMoveSelected();
      return;
    }

    const pile = tableau[column];
    const isTop = index === pile.length - 1;

    if (selected && isTop) {
      if (
        selected.type === "tableau" &&
        selected.column === column &&
        index >= selected.index
      ) {
        selected = null;
        renderSolitaire();
        return;
      }

      if (tryMoveToTableau(column)) {
        return;
      }
    }

    selected = { type: "tableau", column, index };
    renderSolitaire();
  }

  function canMoveToTableau(column) {
    if (!selected) return false;

    const cards = selectedCards();
    if (!cards.length) return false;

    if (
      selected.type === "tableau" &&
      selected.column === column
    ) {
      return false;
    }

    const movingCard = cards[0];
    const destination = tableau[column];

    if (!destination.length) {
      return movingCard.rank === 13;
    }

    const top = destination[destination.length - 1];

    return (
      top.faceUp &&
      isRed(top) !== isRed(movingCard) &&
      top.rank === movingCard.rank + 1
    );
  }

  function tryMoveToTableau(column) {
    if (!selected) return false;

    if (!canMoveToTableau(column)) {
      setMessage("Ide váltakozó színű, eggyel nagyobb lap vagy király kerülhet.");
      return false;
    }

    const moved = removeSelected();
    tableau[column].push(...moved);
    selected = null;
    lastTap = { key: "", time: 0 };

    renderSolitaire();
    setMessage("Sikeres lépés.");
    return true;
  }

  function tryMoveToFoundation(index) {
    if (!selected) return false;

    const cards = selectedCards();

    if (cards.length !== 1) {
      setMessage("Célkupacra egyszerre csak egy lap tehető.");
      return false;
    }

    const card = cards[0];
    const pile = foundations[index];
    const top = pile[pile.length - 1];

    const valid = top
      ? top.suit === card.suit && card.rank === top.rank + 1
      : card.rank === 1;

    if (!valid) {
      setMessage("Az üres célkupacra ász kerülhet; utána azonos színben növekvő sorrend.");
      return false;
    }

    const moved = removeSelected();
    foundations[index].push(moved[0]);
    selected = null;
    lastTap = { key: "", time: 0 };

    renderSolitaire();
    setMessage("A lap a célkupacra került.");
    checkWin();
    return true;
  }

  function autoMoveSelected() {
    if (!selected) return;

    const cards = selectedCards();

    if (cards.length !== 1) {
      setMessage("Lapcsoportot nem lehet automatikusan áthelyezni.");
      return;
    }

    const card = cards[0];

    // Először próbáljuk a szabályos célkupacot.
    const foundationIndex = foundations.findIndex(pile => {
      if (!pile.length) {
        return card.rank === 1;
      }

      const top = pile[pile.length - 1];

      return top.suit === card.suit && card.rank === top.rank + 1;
    });

    if (foundationIndex !== -1) {
      tryMoveToFoundation(foundationIndex);
      return;
    }

    // Ha célkupacra nem tehető, keressünk megfelelő oszlopot.
    const tableauIndex = tableau.findIndex((pile, index) => {
      if (
        selected.type === "tableau" &&
        selected.column === index
      ) {
        return false;
      }

      if (!pile.length) {
        return card.rank === 13;
      }

      const top = pile[pile.length - 1];

      return (
        top.faceUp &&
        isRed(top) !== isRed(card) &&
        top.rank === card.rank + 1
      );
    });

    if (tableauIndex !== -1) {
      tryMoveToTableau(tableauIndex);
      return;
    }

    setMessage("Most nincs szabályos hely, ahová ez a lap áttehető.");
  }

  function checkWin() {
    if (solitaireWon) return;

    const total = foundations.reduce(
      (sum, pile) => sum + pile.length,
      0
    );

    if (total === 52) {
      solitaireWon = true;

      const completedLevel = player().solLevel;
      player().solLevel++;
      save();
      updateHome();

      $("gameLevel").textContent =
        `${player().name} · ${completedLevel}. szint kész`;

      setMessage("Gratulálok! A következő szint feloldva. Indíts új partit a folytatáshoz.");
    }
  }

  window.addEventListener("resize", () => {
    if (!$("gameScreen").hidden && chosenGame === "mahjong") {
      renderMahjong();
    }
  });

  updateHome();
})();
