(function () {
  "use strict";

  function reportTools() {
    const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
    const colors = {"最佳":"#198151", "警戒":"#9a700a", "大余量":"#246c9e", "灰度":"#6b6177", "超限":"#ad3838"};
    const modelName = item => [item.record.make, item.record.model].join(" ");
    const structure = item => [item.record.values["结构"], item.record.cab, item.record.bed,
      item.record.values["版本"]].filter(Boolean).join(" · ");
    const matchSize = item => item.size || item.shipping || item.published || "—";
    const allItems = row => row.evaluated || [];

    function csvCell(value) {
      const original = String(value ?? "");
      const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(original) ? "'" + original : original;
      return '"' + safe.replaceAll('"', '""') + '"';
    }

    function download(name, content, type) {
      const url = URL.createObjectURL(new Blob([content], {type}));
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    }

    function mount(container, report) {
      const displaySize=value=>window.SizeCodes?.label(value,report.source)||value;
      let tab = "概览", search = "", bodyType = "", zone = "", size = "", page = 0, auditPage = 0, cm = false, sort = false;
      const tabs = ["概览", "问题清单", "车型图鉴", "审核记录"];
      const text = (value, max = 240) => escape(String(value ?? "").slice(0, max));
      const length = value => value == null ? "—" : `${Number((value / (cm ? 10 : 1)).toFixed(2))} ${cm ? "cm" : "mm"}`;
      const filtered = () => report.rows.flatMap(row => {
        const items = allItems(row);
        const haystack = [row.line, ...Object.values(row.input), ...items.map(modelName),...items.flatMap(item=>[displaySize(matchSize(item)),displaySize(item.published)])].join(" ").toLowerCase();
        if (!haystack.includes(search.trim().toLowerCase())) return [];
        if (!zone && !size && !bodyType) return [row];
        const evaluated = items.filter(item => (!zone || item.zone === zone || item.status === zone) &&
          (!size || matchSize(item) === size) && (!bodyType || item.record.values["结构"] === bodyType));
        return evaluated.length ? [{...row,evaluated}] : [];
      });

      container.innerHTML = `
        <p class="bf-muted">${escape(report.modeLabel)} · ${escape(report.source)} · ${report.total} 条输入</p>
        ${report.scope ? `<p>筛选导出 · ${escape(report.scope)}</p>` : ""}

        <div class="bf-actions">
          <label>查看 <select data-report-view>${tabs.map(label => `<option>${label}</option>`).join("")}</select></label>
          <label>搜索 <input type="search" data-report-search placeholder="车厂、车型或原行号"></label>
          <label>分区或状态 <select data-report-zone><option value="">全部</option>${[...report.config.riskOrder,
            "不通过", "依据不足", "未匹配"].map(label => `<option>${label}</option>`).join("")}</select></label>
          <label>尺码 <select data-report-size><option value="">全部</option>${[...new Set(report.rows.flatMap(row =>
            allItems(row).map(matchSize)))].sort().map(label => `<option value="${escape(label)}">${escape(displaySize(label))}</option>`).join("")}</select></label>
          <label>车身结构 <select data-report-body-type><option value="">全部结构</option>${[...new Set(report.rows.flatMap(row =>
            allItems(row).map(item => item.record.values["结构"])).filter(Boolean))].sort().map(label => `<option>${escape(label)}</option>`).join("")}</select></label>
          <label>单位 <select data-report-unit><option>mm</option><option>cm</option></select></label>
          <button type="button" data-report-csv>下载筛选明细 CSV</button>
        </div><div data-report-body></div>`;
      const body = container.querySelector("[data-report-body]");
      const selected = field => container.querySelector(`[data-report-${field}]`);
      const status = messages => messages.map(message => text(message)).join("；");
      const label = (item, value) => `<strong style="color:var(--bf-status-ink,${colors[item.zone] || "inherit"})">${escape(value)}</strong>`;

      function table(head, rows, empty = "暂无记录") {
        return rows.length ? `<div class="bf-table"><table><thead><tr>${head.map(value => `<th>${value}</th>`).join("")}</tr></thead>
          <tbody>${rows.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` :
          `<p class="bf-muted">${empty}</p>`;
      }

      function memberRow(row, item) {
        return [row.line, `<button data-locate="${row.line}">${escape(modelName(item))}</button>`, escape(structure(item)),
          item.years.join("、"), escape(displaySize(matchSize(item))), escape(displaySize(item.published) || "—") + (window.FitLinks?.resources(item.published,report.source==="TM"?"US":report.source)||""), length(item.delta),
          label(item, item.zone || "—"), escape(item.status), status(item.reasons)];
      }
      function memberRows(rows) {
        return rows.flatMap(row => allItems(row).map(item => ({row, item})));
      }
      const memberHeaders = ["原行", "车型", "配置", "年份", "分析／发货尺码", "发布匹配尺码", "长度余量", "分区", "规则", "原因"];

      function overview(rows) {
        const summary = window.BatchFitmentData.summarize(rows, report.config);
        const items = memberRows(rows);
        const counts = new Map();
        for (const item of summary.pairs) {
          const name = matchSize(item);
          if (!counts.has(name)) counts.set(name, {});
          const bucket = item.zone || item.status;
          const detail = counts.get(name);
          detail[bucket] = (detail[bucket] || 0) + 1;
        }
        const renderBars = ([name, groups]) => {
          const total = Object.values(groups).reduce((a, b) => a + b, 0);
          return `<div class="bf-bar-row"><strong>${escape(displaySize(name))} · ${total}</strong><div class="bf-bar">
            ${Object.entries(groups).map(([bucket, count]) => `<button data-zone="${escape(bucket)}" data-size="${escape(name)}"
              style="background:${colors[bucket] || "#43536a"};flex:${count}">${escape(bucket)} ${count}</button>`).join("")}</div></div>`;
        };
        const ranges = rows.slice(page * 20, page * 20 + 20).map(row => {
          const list = allItems(row).filter(item => item.delta !== null).sort((a, b) => a.delta - b.delta);
          const a = list[0], b = list.at(-1);
          const position = delta => Math.min(100, Math.max(0, (delta + 100) / 7));
          const rail = a ? `<div class="bf-range" aria-hidden="true"><span style="left:${position(a.delta)}%;
            width:${Math.max(1, position(b.delta) - position(a.delta))}%"></span></div>` : "—";
          return [`<button data-locate="${row.line}">第 ${row.line} 行 · ${escape(row.input["车型"])}</button>`,
            rail, a ? `${length(a.delta)} · ${escape(modelName(a))} · ${escape(structure(a))}` : "—",
            b ? `${length(b.delta)} · ${escape(modelName(b))} · ${escape(structure(b))}` : "—"];
        });
        return `        <h3>${report.mode === "auto" ? "尺码分配与拆分" : "输入尺码与发布尺码差异"}</h3>
        ${table(["输入车型与年份","尺码与覆盖范围"], rows.slice(page * 20, page * 20 + 20).map(row => {
          const groups = new Map();
          allItems(row).forEach(item => {
            const name = report.mode === "auto" ? (matchSize(item) === "—" ? "未匹配" : displaySize(matchSize(item))) : `${displaySize(item.size)} → ${displaySize(item.shipping || item.published) || "未匹配"}`;
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(`${modelName(item)} ${structure(item)} ${item.years.join("、")}`);
          });
          return [escape([row.input.车厂,row.input.车型,row.input.年份].filter(Boolean).join(" ")), [...groups].map(([name, ranges]) => `<details><summary>${escape(name)} · ${ranges.length} 项</summary>${ranges.map(escape).join("<br>")}</details>`).join("") || "—"];
        }))}
        ${pagination(rows.length,20)}
        <details class="bf-report-stats"><summary>详细统计与长度余量</summary><div class="bf-metrics">${[
          ["可判定车型",summary.count],["灰度车型",summary.gray],["灰度占比",summary.percent],
          ["涉及输入行",summary.grayRows],["评价对",summary.pairs.length],["一车多码",summary.multi],
          ...["未匹配","依据不足","不通过"].map(status => [status + "（评价对）",summary.pairs.filter(item => item.status === status).length]),
          ["排除", rows.filter(row => row.status === "EXCLUDED").length],
          ["定制", rows.filter(row => row.status === "CUSTOM_SKIPPED").length]
        ].map(([title,value]) => `<div><small>${title}</small><strong>${value}</strong></div>`).join("")}</div>
        ${!items.length ? "<p>审核清单 · 无可分析记录</p>" : ""}
        <p class="bf-muted">按车型尺寸记录去重。已有尺码按尺寸身份与输入尺码形成评价对。
          长度余量按规则长上限减车辆长度计算，规则状态独立显示。</p>
        <h3>尺码 × 风险 · 去重评价对</h3>${[...counts].map(renderBars).join("")}
        <h3>输入行余量区间</h3>${table(["输入记录","区间 · −100 至 600 mm","最小值","最大值"], ranges)}
        </details>`;
      }

      function pagination(count, perPage) {
        return count > perPage ? `<div class="bf-actions"><button data-report-page="-1" ${page === 0 ? "disabled" : ""}>上一页</button>
          <span>${page + 1} / ${Math.ceil(count / perPage)}</span>
          <button data-report-page="1" ${(page + 1) * perPage >= count ? "disabled" : ""}>下一页</button></div>` : "";
      }

      function catalog(rows) {
        const list = rows.slice(page * 20, page * 20 + 20);
        return list.map(row => {
          const items = allItems(row);
          if (!items.length) return "";
          const requested = window.BatchFitmentData.parseYears(row.input["年份"]);
          const years = requested.length ? requested : [...new Set(items.flatMap(item => item.years))].sort((a,b) => a-b);
          return `<details class="bf-car" id="batch-row-${row.line}"><summary>第 ${row.line} 行 · ${escape(row.input["车厂"])} ${escape(row.input["车型"])} · ${items.length} 个尺寸记录</summary>
            <h4>配置 × 年份</h4>${table(["配置与尺寸身份", ...years],
              items.map(item => [`${escape(structure(item))}<br><small>${escape(item.id)}</small>`, ...years.map(year =>
                item.years.includes(year) ? label(item, item.zone || item.status) : '<span class="bf-muted">缺</span>')]))}
            <h4>尺寸图鉴 · 长 × 宽 × 高</h4>
            ${table(["配置","尺寸(mm)","规则 ID","条件与结论"], items.map(item => {
              const values = item.record.values;
              return [escape(structure(item)), ["L-MM","W-MM","H-MM"].map(field => escape(values[field] || "—")).join(" × "),
                escape(item.ruleId || "—") + (window.FitLinks?.resources(item.published,report.source==="TM"?"US":report.source)||""), `${escape(item.status)} · ${length(item.delta)}
                <details><summary>查看规则与车辆条件</summary>${Object.entries(item.rule || {}).map(([k,v]) => `${escape(k)} ${escape(v)}`).join(" · ")}
                <p>车辆分类 ${escape(values["分类"])} · 插片指数 ${escape(values["插片指数"] || "—")} · ${status(item.reasons)}</p></details>
                ${item.comparison?.length ? `<details><summary>相邻尺码 · 对比参考</summary>${item.comparison.map(band =>
                  `<div>${escape(displaySize(band.size))} · 长度范围 ${length(band.lower)} 至 ${length(band.upper)} · 余量 ${length(band.delta)}</div>`).join("")}</details>` : ""}`];
            }))}
            <h4>车长 × 年份</h4><canvas data-bf-scatter="${row.line}" aria-label="车长和年份散点图，明细见上表"></canvas></details>`;
        }).join("") + pagination(rows.length, 20);
      }

      function draw(canvas, row) {
        const points = allItems(row).flatMap(item => item.years.map(year => ({year, length: Number(item.record.values["L-MM"]), item}))).filter(point => point.length > 0);
        if (!points.length) return;
        const width = canvas.width = Math.max(275, canvas.clientWidth);
        const height = canvas.height = 172;
        const coord = canvas.getContext("2d");
        const years = points.map(point => point.year), lengths = points.map(point => point.length);
        const x0 = Math.min(...years), x1 = Math.max(...years), y0 = Math.min(...lengths), y1 = Math.max(...lengths);
        coord.fillStyle = getComputedStyle(canvas).color;
        coord.fillText(`${y0}–${y1} mm`, 5, 12);
        coord.fillText(`${x0}–${x1}`, 5, height - 6);
        for (const point of points) {
          const x = 28 + (width - 48) * (x0 === x1 ? .5 : (point.year - x0) / (x1 - x0));
          const y = height - 24 - (height - 49) * (y0 === y1 ? .5 : (point.length - y0) / (y1 - y0));
          coord.beginPath(); coord.arc(x, y, 4, 0, Math.PI * 2);
          coord.fillStyle = colors[point.item.zone] || "#43536a"; coord.fill();
        }
      }

      function render() {
        const rows = filtered();
        selected("view").value = tab;
        if (tab === "概览") body.innerHTML = overview(rows);
        if (tab === "问题清单") {
          const list = memberRows(rows).filter(({item}) => zone || size || item.status !== "通过" || item.zone !== "最佳");
          if (sort) list.sort((a, b) => (a.item.delta ?? Infinity) - (b.item.delta ?? Infinity));
          body.innerHTML = `<p>${list.length} 条成员评价 <button data-sort>按超出程度排序</button></p>` +
            table(memberHeaders, list.slice(page * 40, page * 40 + 40).map(({row, item}) => memberRow(row, item))) + pagination(list.length, 40);
        }
        if (tab === "车型图鉴") {
          body.innerHTML = catalog(rows);
          for (const details of body.querySelectorAll(".bf-car")) details.ontoggle = () => {
            const canvas = details.querySelector("canvas");
            if (details.open && canvas) draw(canvas, rows.find(row => row.line === +canvas.dataset.bfScatter));
          };
        }
        if (tab === "审核记录") {
          const visible = new Set(rows.map(row => row.line));
          const events = report.audit.filter(entry => visible.has(entry.line) || entry.line == null);
          const skipped = rows.filter(row => ["EXCLUDED", "CUSTOM_SKIPPED"].includes(row.status));
          body.innerHTML = `<details><summary>版本、SHA 与字段映射</summary><pre>${escape(JSON.stringify(report.provenance, null, 2))}</pre></details>
            <details><summary>未分析清单 · ${skipped.length} 行</summary>${table(["行","车型","状态","原因"], skipped.map(row =>
            [row.line, escape([row.input["车厂"],row.input["车型"]].join(" ")),
              row.status === "EXCLUDED" ? "已排除" : "定制 · 暂不分析", escape(row.reason || row.issue || "定制尺码")]))}</details>
            <h3>原始与确认输入</h3>${table(["行","原输入","工作输入","状态","原因"], rows.slice(page * 30, page * 30 + 30).map(row =>
            [row.line, escape(JSON.stringify(row.raw)), escape(JSON.stringify(row.input)), escape(row.status), escape(row.reason || row.issue || "")]))}
            ${pagination(rows.length, 30)}
            <h3>操作记录（会话内）</h3>${table(["时间","原行","操作","详情"], events.slice(auditPage * 50, auditPage * 50 + 50).map(entry =>
            [escape(entry.time), entry.line || "—", escape(entry.action), escape(JSON.stringify(entry.detail || {}))]))}
            ${events.length > 50 ? `<div class="bf-actions"><button data-audit-page="-1" ${auditPage ? "" : "disabled"}>上一页</button>
            <span>${auditPage + 1} / ${Math.ceil(events.length / 50)}</span>
            <button data-audit-page="1" ${(auditPage + 1) * 50 >= events.length ? "disabled" : ""}>下一页</button></div>` : ""}`;
        }
      }

      const reset = () => { page = 0; auditPage = 0; render(); };
      selected("view").onchange = event => { tab = event.target.value; reset(); };
      selected("search").oninput = event => { search = event.target.value; reset(); };
      selected("zone").onchange = event => { zone = event.target.value; reset(); };
      selected("size").onchange = event => { size = event.target.value; reset(); };
      selected("body-type").onchange = event => { bodyType = event.target.value; reset(); };
      selected("unit").onchange = event => { cm = event.target.value === "cm"; render(); };
      selected("csv").onclick = () => {
        const header = ["原行","车厂","车型","结构","年份","尺码","发布匹配尺码","规则ID","余量mm","分区","规则状态","说明"];
        const data = filtered().flatMap(row => allItems(row).length ? allItems(row).map(item =>
          [row.line, item.record.make, item.record.model, structure(item), item.years.join(";"), matchSize(item), item.published,
            item.ruleId, item.delta, item.zone, item.status, item.reasons.join("；")]) :
          [[row.line, row.input["车厂"], row.input["车型"], row.input["结构"], row.input["年份"], row.input["尺码"], "", "", "", "", row.status, row.reason || row.issue]]);
        download("批量尺码分析-明细.csv", "\uFEFF" + [header, ...data].map(row => row.map(csvCell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
      };
      container.onclick = event => {
        const button = event.target.closest("button");
        if (!button) return;
        if (button.dataset.reportPage) { page += +button.dataset.reportPage; render(); }
        if (button.dataset.auditPage) { auditPage += +button.dataset.auditPage; render(); }
        if (Object.hasOwn(button.dataset, "sort")) { sort = !sort; reset(); }
        if (button.dataset.zone) {
          zone = selected("zone").value = button.dataset.zone;
          size = selected("size").value = button.dataset.size;
          tab = "问题清单"; reset();
        }
        if (button.dataset.locate) {
          tab = "车型图鉴";
          page = Math.floor(filtered().findIndex(row => row.line === +button.dataset.locate) / 20);
          render();
          const target = body.querySelector(`#batch-row-${button.dataset.locate}`);
          if (target) { target.open = true; target.scrollIntoView({block:"nearest"}); }
        }
      };
      render();
      return () => ({rows: filtered(), scope: [bodyType && `结构 ${bodyType}`, search && `搜索 ${search}`, zone && `状态 ${zone}`, size && `尺码 ${size}`].filter(Boolean).join(" · ") || "全部"});
    }
    return {mount, download, escape, csvCell};
  }

  const tools = reportTools();
  function exportHtml(report, css, dataScript) {
    const scriptSafe = script => script.replace(/<\/script/gi, "<\\/script");
    const payload = JSON.stringify(report).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>批量尺码分析</title>
<style>${css}</style></head><body class="bf-offline"><main class="bf-window"><h1>批量尺码分析</h1><div id="report"></div></main>
<script type="application/json" id="payload">${payload}</script>
<script>${scriptSafe(dataScript)}</script>
<script>(${reportTools.toString()})().mount(document.getElementById("report"),JSON.parse(document.getElementById("payload").textContent));</script>
</body></html>`;
    tools.download("批量尺码分析.html", html, "text/html;charset=utf-8");
  }
  window.BatchFitmentReport = {...tools, exportHtml};
})();
