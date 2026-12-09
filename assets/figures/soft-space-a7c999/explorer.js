// Steering explorer: pick a model, a direction and a strength, then read what the model says when asked to repeat each pushed word, or the full replies for one prompt.
(function () {
  const root = document.getElementById("ss-explorer");
  if (!root) return;
  const base = root.dataset.base;
  const cache = {};
  const state = { model: null, direction: null, strength: -0.6, view: "probe", filter: "changed", word: null };
  const CATEGORY_LABELS = {
    same: "same word",
    case: "capitalization",
    form: "other form",
    absent: "reads as absent",
    other: "different word",
    nothing: "no word",
  };

  function el(tag, attributes, children) {
    const node = document.createElement(tag);
    Object.entries(attributes || {}).forEach(([key, value]) => {
      if (key === "text") node.textContent = value;
      else if (key === "on") Object.entries(value).forEach(([event, handler]) => node.addEventListener(event, handler));
      else node.setAttribute(key, value);
    });
    (children || []).forEach((child) => child && node.appendChild(child));
    return node;
  }

  function directionLabel(name) {
    if (name === "fit") return "dial (mean gradient)";
    if (name === "token_id") return "token id";
    if (name.startsWith("eig_u")) return "eigenvector " + name.slice(5);
    if (name.startsWith("random")) return "random " + (name.slice(6) || "1");
    return name;
  }

  function key(direction, strength) {
    return direction + "|" + (Number.isInteger(strength) ? strength.toFixed(0) : String(strength));
  }

  function wordOffDirections(data) {
    return data.directions.filter((direction) =>
      data.strengths.some((strength) => {
        const cell = data.summary[key(direction, strength)];
        return cell && cell.absent >= 100 && cell.damage < 0.5;
      })
    );
  }

  async function load(name, replies) {
    const file = replies ? name + "-replies.json" : name + ".json";
    if (!(file in cache)) cache[file] = fetch(base + "/" + file).then((response) => response.json());
    return cache[file];
  }

  function highlighted(word) {
    const prompt = word.prompt;
    const start = word.start;
    const end = start + word.word.length;
    if (end > prompt.length) return el("span", { text: prompt });
    return el("span", {}, [
      document.createTextNode(prompt.slice(0, start)),
      el("mark", { class: "ss-word", text: prompt.slice(start, end) }),
      document.createTextNode(prompt.slice(end)),
    ]);
  }

  function chip(category) {
    return el("span", { class: "ss-chip ss-" + category, text: CATEGORY_LABELS[category] });
  }

  function card(title, text, note) {
    return el("div", { class: "ss-card" }, [
      el("div", { class: "ss-card-title", text: title }),
      note ? el("div", { class: "ss-card-note", text: note }) : null,
      el("pre", { text: text }),
    ]);
  }

  async function render() {
    const models = await load("models", false);
    const model = models.find((entry) => entry.name === state.model) || models[0];
    state.model = model.name;
    const data = await load(model.name, false);
    if (!data.directions.includes(state.direction)) {
      state.direction = wordOffDirections(data)[0] || data.directions[0];
    }
    if (!data.strengths.includes(state.strength)) state.strength = data.strengths[0];
    const wordOff = wordOffDirections(data);
    const cellKey = key(state.direction, state.strength);
    const summary = data.summary[cellKey];

    const controls = el("div", { class: "ss-controls" }, [
      el("label", {}, [
        el("span", { text: "Model" }),
        el(
          "select",
          { on: { change: (event) => { state.model = event.target.value; state.word = null; render(); } } },
          models.map((entry) => el("option", Object.assign({ value: entry.name, text: entry.label }, entry.name === model.name ? { selected: "" } : {})))
        ),
      ]),
      el("label", {}, [
        el("span", { text: "Direction" }),
        el(
          "select",
          { on: { change: (event) => { state.direction = event.target.value; render(); } } },
          data.directions.map((direction) =>
            el("option", Object.assign({ value: direction, text: directionLabel(direction) + (wordOff.includes(direction) ? "  · word off" : "") }, direction === state.direction ? { selected: "" } : {}))
          )
        ),
      ]),
      el("div", { class: "ss-strengths" }, [
        el("span", { text: "Strength" }),
        el(
          "div",
          { class: "ss-buttons" },
          data.strengths.map((strength) =>
            el("button", {
              type: "button",
              class: strength === state.strength ? "active" : "",
              text: (strength > 0 ? "+" : "") + strength.toFixed(1),
              on: { click: () => { state.strength = strength; render(); } },
            })
          )
        ),
      ]),
    ]);

    const summaryLine = el("p", { class: "ss-summary" }, [
      el("strong", { text: summary.absent + " of " + data.words.length }),
      document.createTextNode(" pushed words read as absent and " + summary.changed + " are not repeated exactly. In the original prompts, "),
      el("strong", { text: summary.closer + " of " + summary.content }),
      document.createTextNode(" replies end closer to the word-deleted reply than to the original (median KL to the original " + summary.damage.toFixed(2) + ")."),
    ]);

    const tabs = el("div", { class: "ss-tabs" }, [
      ["probe", "Repeat the word"],
      ["prompt", "One prompt"],
    ].map(([view, label]) =>
      el("button", { type: "button", class: state.view === view ? "active" : "", text: label, on: { click: () => { state.view = view; render(); } } })
    ));

    const body = state.view === "probe" ? probeView(data, cellKey) : await promptView(model, data, cellKey);
    root.replaceChildren(controls, summaryLine, tabs, body);
  }

  function probeView(data, cellKey) {
    const filters = el("div", { class: "ss-filter" }, [
      ["changed", "Only changed answers"],
      ["all", "All 160 words"],
    ].map(([filter, label]) =>
      el("button", { type: "button", class: state.filter === filter ? "active" : "", text: label, on: { click: () => { state.filter = filter; render(); } } })
    ));
    const rows = data.words
      .map((word, number) => ({ word, number, cell: word.cells[cellKey] }))
      .filter((row) => row.cell && (state.filter === "all" || row.cell[1] !== "same"));
    const table = el("table", {}, [
      el("thead", {}, [el("tr", {}, ["Word", "Answer when asked to repeat it", "Reading"].map((text) => el("th", { text })))]),
      el("tbody", {}, rows.map((row) =>
        el("tr", { class: "ss-row", title: row.word.prompt, on: { click: () => { state.word = row.number; state.view = "prompt"; render(); } } }, [
          el("td", { class: "ss-mono", text: row.word.word.trim() }),
          el("td", { class: "ss-mono", text: row.cell[0] || "(nothing)" }),
          el("td", {}, [chip(row.cell[1])]),
        ])
      )),
    ]);
    const note = el("p", { class: "ss-note-small", text: rows.length + " words shown. Tap a row to see that prompt's replies." });
    return el("div", {}, [filters, note, el("div", { class: "ss-table-wrap" }, [table])]);
  }

  async function promptView(model, data, cellKey) {
    const replies = model.replies ? await load(model.name, true) : null;
    const order = data.words
      .map((word, number) => ({ word, number, full: Boolean(replies && replies.replies[number]) }))
      .sort((first, second) => Number(second.full) - Number(first.full));
    if (state.word === null || !data.words[state.word]) state.word = order[0].number;
    const word = data.words[state.word];
    const cell = word.cells[cellKey];
    const picker = el("label", { class: "ss-picker" }, [
      el("span", { text: "Word" }),
      el(
        "select",
        { on: { change: (event) => { state.word = Number(event.target.value); render(); } } },
        order.map((entry) =>
          el("option", Object.assign({ value: entry.number, text: (entry.full ? "★ " : "") + entry.word.word.trim() + "  ·  " + entry.word.prompt.slice(0, 50) }, entry.number === state.word ? { selected: "" } : {}))
        )
      ),
    ]);
    const full = replies && replies.replies[state.word] ? replies.replies[state.word][cellKey] : null;
    const pushedTitle = "Pushed along " + directionLabel(state.direction) + " at " + (state.strength > 0 ? "+" : "") + state.strength.toFixed(1);
    const pushed = full
      ? card(pushedTitle, full, "KL to original " + cell[2].toFixed(2) + " · to word-deleted " + cell[3].toFixed(2))
      : card(pushedTitle, "Full replies to pushed prompts were generated for Llama's 30 most deletion-sensitive words (marked ★).", "KL to original " + cell[2].toFixed(2) + " · to word-deleted " + cell[3].toFixed(2));
    return el("div", {}, [
      picker,
      el("p", { class: "ss-prompt" }, [highlighted(word)]),
      el("p", { class: "ss-probe" }, [
        document.createTextNode("Asked to repeat the pushed word, the model says "),
        el("span", { class: "ss-mono", text: "“" + (cell[0] || "") + "”" }),
        document.createTextNode(" "),
        chip(cell[1]),
      ]),
      el("div", { class: "ss-cards" }, [
        // The sweep's unpushed reply has the same length as its pushed replies, so it is the fairer comparison when present.
        card("Original reply", full && replies.replies[state.word].none ? replies.replies[state.word].none : word.original),
        card("Word deleted", word.deleted),
        pushed,
      ]),
    ]);
  }

  render();
})();
