function mountNodeNavigation(config) {
  const body = document.body;
  const rail = document.createElement("div");
  rail.id = "node-rail";
  const top = document.createElement("div");
  top.className = "rail-head";
  const overview = document.createElement("a");
  overview.className = "rail-overview";
  overview.textContent = "车型资料库";
  const fromArchive = location.pathname.split("/").includes("artifacts");
  overview.href = fromArchive ? config.archive : config.current;
  const root = new URL(".", overview.href);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "rail-toggle";
  button.setAttribute("aria-controls", "node-links");
  const nav = document.createElement("nav");
  nav.id = "node-links";
  nav.setAttribute("aria-label", "节点导航");
  for (const entry of config.entries) {
    const link = document.createElement("a");
    link.href = new URL(entry.page.split("/").map(encodeURIComponent).join("/"), root).href;
    const code = document.createElement("small");
    code.textContent = entry.code;
    link.append(code, document.createTextNode(entry.name));
    if (entry.id === config.id) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  top.append(overview, button);
  rail.append(top, nav);
  body.prepend(rail);
  body.classList.add("has-node-nav");
  function toggle(open) {
    body.classList.toggle("nav-closed", !open);
    button.setAttribute("aria-expanded", String(open));
    button.title = button.ariaLabel = open ? "收起节点导航" : "展开节点导航";
    button.textContent = open ? "‹" : "☰";
  }
  const narrow = matchMedia("(max-width:800px)");
  toggle(!narrow.matches);
  narrow.addEventListener("change", () => toggle(!narrow.matches));
  button.onclick = () => toggle(body.classList.contains("nav-closed"));
  rail.onkeydown = event => {
    if (event.key === "Escape") { toggle(false); button.focus(); }
  };
}

function createNodeSheet(update, read, rows) {
  const filters = new Map();
  let sortKey = null, direction = 0;
  const collator = new Intl.Collator("zh-CN", { numeric:true, sensitivity:"base" });
  const text = value => String(value ?? "");
  const decimal = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  function compare(a, b) {
    if (a === "" || b === "") return a === b ? 0 : a === "" ? 1 : -1;
    const value = decimal.test(a) && decimal.test(b) ? Number(a) - Number(b) : collator.compare(a,b);
    return direction * value;
  }
  function matches(raw, condition) {
    const { op, term } = condition;
    if (op === "empty") return raw === "";
    if (op === "equal") return raw === term;
    if (op === "greater" || op === "less") {
      if (!decimal.test(raw) || !decimal.test(term)) return false;
      return op === "greater" ? Number(raw) > Number(term) : Number(raw) < Number(term);
    }
    return raw.toLocaleLowerCase().includes(term.toLocaleLowerCase());
  }
  function apply(data) {
    let visible = data;
    if (filters.size) visible = data.filter(row => {
      for (const [key, condition] of filters) if (!matches(text(read(row,key)), condition)) return false;
      return true;
    });
    if (direction) visible = [...visible].sort((a,b) => compare(text(read(a,sortKey)), text(read(b,sortKey))));
    return visible;
  }
  function reset() { filters.clear(); sortKey=null; direction=0; }
  function openFilter(key, label, trigger) {
    const dialog = document.createElement("dialog");
    dialog.className = "sheet-dialog";
    dialog.setAttribute("aria-label", "筛选 " + label);
    dialog.innerHTML = '<form><strong></strong><label>条件<select name="op"><option value="contains">包含</option><option value="equal">等于</option><option value="empty">空白</option><option value="greater">大于</option><option value="less">小于</option></select></label><label>值<input name="term" list="sheet-values" autocomplete="off"><datalist id="sheet-values"></datalist></label><div class="sheet-actions"><button type="button" name="clear">清除此列</button><button type="button" name="all">清除全部</button><button type="button" name="cancel">取消</button><button class="sheet-apply">应用</button></div></form>';
    const form=dialog.querySelector("form"), op=form.elements.op, input=form.elements.term;
    form.querySelector("strong").textContent="筛选 · " + label;
    const current=filters.get(key);
    op.value=current?.op || "contains";
    input.value=current?.term || "";
    function suggest() {
      const options = dialog.querySelector("datalist");
      options.replaceChildren();
      const seen=new Set(), query=input.value.toLocaleLowerCase();
      for (const row of rows()) {
        const value=text(read(row,key));
        if (!value || seen.has(value) || !value.toLocaleLowerCase().includes(query)) continue;
        options.append(new Option(value,value));
        seen.add(value);
        if (seen.size === 60) break;
      }
    }
    function sync() { input.disabled=op.value==="empty"; input.setCustomValidity(""); }
    op.onchange=sync; input.oninput=()=>{input.setCustomValidity("");suggest();};
    const finish = changed => {
      dialog.close();
      if (changed) update();
    };
    form.onsubmit=event=>{
      event.preventDefault();
      if (["greater","less"].includes(op.value) && !decimal.test(input.value.trim())) {
        input.setCustomValidity("请输入数字"); input.reportValidity(); return;
      }
      if (op.value !== "empty" && !input.value) filters.delete(key);
      else filters.set(key,{op:op.value,term:input.value.trim()});
      finish(true);
    };
    form.elements.clear.onclick=()=>{filters.delete(key);finish(true);};
    form.elements.all.onclick=()=>{filters.clear();finish(true);};
    form.elements.cancel.onclick=()=>finish(false);
    dialog.onclose=()=>{
      dialog.remove();
      const replacement=[...document.querySelectorAll(".sheet-filter")].find(b=>b.dataset.column===String(key));
      (replacement || trigger).focus({preventScroll:true});
    };
    document.body.append(dialog);sync();suggest();dialog.showModal();
    (input.disabled ? op : input).focus();
  }
  function heading(key, label, external) {
    const th=document.createElement("th"), box=document.createElement("div");
    box.className="sheet-head"; th.scope="col";
    const sort=document.createElement("button"), filter=document.createElement("button");
    sort.type=filter.type="button";
    const order=external ? external.direction : key===sortKey ? direction : 0;
    th.setAttribute("aria-sort",order>0?"ascending":order<0?"descending":"none");
    sort.textContent=label+(order>0?" ↑":order<0?" ↓":"");
    sort.title="排序 · "+label;
    sort.onclick=external ? external.sort : ()=>{
      direction=sortKey!==key || direction===0 ? 1 : direction===1 ? -1 : 0;
      sortKey=key;update();
      [...document.querySelectorAll("th .sheet-head button:first-child")].find(b=>b.title===sort.title)?.focus({preventScroll:true});
    };
    const condition=filters.get(key);
    th.classList.toggle("has-filter",Boolean(condition));
    filter.className="sheet-filter"; filter.dataset.column=String(key); filter.textContent="▾";
    filter.title=condition ? "筛选 "+label+"（已启用）" : "筛选 "+label;
    filter.setAttribute("aria-label",filter.title);
    filter.onclick=()=>openFilter(key,label,filter);
    box.append(sort,filter);th.append(box);return th;
  }
  return {apply, reset, heading};
}

