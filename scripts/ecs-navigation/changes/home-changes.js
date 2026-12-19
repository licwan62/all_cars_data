(() => {
  const $ = id => document.getElementById(id);
  const sheet = $("change");
  let offset = 0, generation = 0, timer, item, trigger, lines, shown, root = false;
  const short = version => version.slice(0, 8);
  const stamp = date => new Date(date).toLocaleString("sv-SE", {timeZone:"Asia/Shanghai"}).slice(0,16);
  function node(tag, label) {
    const el = document.createElement(tag);
    el.textContent = label;
    return el;
  }
  async function api(params, payload) {
    const response = await fetch("/home-changes?" + new URLSearchParams(params), payload ? {
      method:"POST", headers:{"Content-Type":"application/json","X-Change-Request":"1"},
      body:JSON.stringify(payload)
    } : {cache:"no-store"});
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "日志请求失败，请刷新后重试");
    return result;
  }
  async function list(focusId) {
    const token = ++generation;
    try {
      const data = await api({q:$("lookup").value.trim(), category:$("category").value, mark:$("mark").value, offset});
      if (token !== generation) return;
      root = data.root;
      $("create").hidden = !root;
      if (offset && !data.rows.length) {
        offset = Math.max(0, offset - 5);
        return list();
      }
      $("count").textContent = data.total + " 条";
      $("page").textContent = data.total ? (offset/5+1) + " / " + Math.ceil(data.total/5) : "";
      $("prev").disabled = !offset;
      $("next").disabled = offset + 5 >= data.total;
      $("entries").replaceChildren();
      if (!data.total) $("entries").textContent = "没有符合条件的日志";
      for (const row of data.rows) {
        const button = node("button", "");
        button.title = row.title;
        const badge = node("em", row.mark);
        badge.dataset.mark = row.mark;
        button.append(node("time",stamp(row.published).slice(5)), node("b",row.category), node("strong",row.title), badge);
        button.onclick = () => open(button, row.id);
        $("entries").append(button);
        if (focusId === row.id) button.focus({preventScroll:true});
      }
    } catch {
      if (token !== generation) return;
      const retry = node("button", "日志暂不可用，点击重试");
      retry.onclick = () => list();
      $("entries").replaceChildren(retry);
    }
  }
  function detailPage() {
    for (const line of lines.slice(shown,shown+50)) {
      const div = node("div","");
      const at = line.indexOf("｜");
      if (at < 0) div.textContent = line;
      else div.append(node("strong",line.slice(0,at)),line.slice(at+1));
      $("details").append(div);
    }
    shown += 50;
    $("more").hidden = shown >= lines.length;
  }
  function filter() {
    const key = $("within").value.toLowerCase().trim();
    lines = (item.evidence || "").split("\n").filter(s => s.toLowerCase().includes(key));
    $("details").textContent = lines.length ? "" : "没有匹配明细";
    shown = 0;
    detailPage();
  }
  async function open(button, id) {
    trigger = button;
    item = null;
    $("error").textContent = $("meta").textContent = "";
    $("heading").textContent = id ? "日志详情" : "新增日志";
    $("editor").hidden = $("comparison").hidden = $("content").hidden = true;
    sheet.showModal();
    sheet.scrollTop = 0;
    if (matchMedia("(max-width:760px)").matches) history.pushState({change:true},"");
    try {
      const data = id ? await api({id}) : {root,mark:"待标记"};
      if (!sheet.open || trigger !== button) return;
      item = data;
      const versions = data.version ? " · " + short(data.previous) + " → " + short(data.version) : "";
      $("meta").textContent = id ? stamp(data.published) + " · " + data.category + versions + " · " + data.mark : "";
      $("content").hidden = data.root;
      $("content").querySelector("h3").textContent = data.title || "";
      $("content").querySelector("p").textContent = data.body || "";
      $("editor").hidden = !data.root;
      $("remove").hidden = !id;
      $("subject").value = data.title || "";
      $("note").value = data.body || "";
      $("decision").value = data.mark;
      $("comparison").hidden = !data.evidence;
      $("within").value = $("lookup").value.trim();
      if (data.evidence) {
        if (!data.evidence.toLowerCase().includes($("within").value.toLowerCase())) $("within").value = "";
        filter();
      }
      if (!id) $("subject").focus();
    } catch (err) { $("error").textContent = err.message; }
  }
  async function save(action) {
    const record = item;
    $("save").disabled = $("remove").disabled = true;
    try {
      await api({}, {action, id:record.id, revision:record.revision, title:$("subject").value,
        body:$("note").value, mark:$("decision").value});
      if (item === record) sheet.close();
      if (action === "create") {
        for (const id of ["lookup","category","mark"]) $(id).value = "";
        offset = 0;
      }
      await list(record.id);
    } catch (err) { $("error").textContent = err.message; }
    finally { $("save").disabled = $("remove").disabled = false; }
  }
  $("editor").onsubmit = e => {e.preventDefault(); save(item.id ? "update" : "create");};
  $("remove").onclick = () => {if(confirm("确认删除这条更改日志？")) save("delete");};
  $("dismiss").onclick = () => sheet.close();
  sheet.addEventListener("click", e => {
    const r = sheet.getBoundingClientRect();
    if (e.target === sheet && (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom)) sheet.close();
  });
  sheet.onclose = () => {
    if (history.state?.change) history.back();
    trigger?.focus({preventScroll:true});
  };
  window.addEventListener("popstate", () => {if(sheet.open) sheet.close();});
  $("create").onclick = () => open($("create"));
  $("prev").onclick = () => {offset -= 5; list();};
  $("next").onclick = () => {offset += 5; list();};
  $("more").onclick = detailPage;
  $("within").oninput = filter;
  for (const id of ["lookup","category","mark"]) $(id).oninput = () => {
    offset = 0;
    clearTimeout(timer);
    timer = setTimeout(() => list(),150);
  };
  for (const el of [sheet,$("lookup")]) el.addEventListener("keydown", e => {
    if (e.key === "/") e.stopPropagation();
  });
  list();
})();
