(function () {
  "use strict";

  var STORAGE_KEY = "handover_hub_v1";

  var STATUS = {
    ongoing: { label: "进行中", cls: "st-ongoing" },
    paused: { label: "暂停", cls: "st-paused" },
    todo: { label: "待接手", cls: "st-todo" },
    done: { label: "已完成", cls: "st-done" }
  };

  function uid() { return Math.random().toString(36).slice(2, 9); }
  function nowISO() { return new Date().toISOString(); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso); if (isNaN(d.getTime())) return "";
    function p(n) { return String(n).padStart(2, "0"); }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function sanitizeColor(c) {
    if (typeof c === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c)) return c;
    return "#6366f1";
  }
  function validStatus(s) { return STATUS[s] ? s : "ongoing"; }

  function defaultState() {
    var t = nowISO();
    return {
      theme: "dark",
      categories: [
        {
          id: uid(), name: "示例分类", color: "#6366f1", projects: [
            {
              id: uid(), name: "论文冲刺 PWA", status: "done",
              summary: "番茄钟 + 任务看板的纯静态 PWA，已部署到 GitHub Pages，可安装。",
              done: "完成看板 / 番茄钟 / 数据可视化\n修复重绘抖动、接入内联编辑\n部署 GitHub Pages 长期访问",
              todo: "补充单元测试\n打磨移动端细节",
              notes: "数据存 localStorage；导入 JSON 时已做结构校验，注意别覆盖正常数据。",
              links: "https://github.com/witguang/thesis-sprint\nhttps://witguang.github.io/thesis-sprint/",
              env: "纯静态，无构建；预览：python3 -m http.server",
              owner: "witguang",
              createdAt: t, updatedAt: t
            }
          ]
        }
      ]
    };
  }

  function normalizeState(s) {
    if (!s || typeof s !== "object") s = {};
    if (!Array.isArray(s.categories)) s.categories = [];
    s.categories.forEach(function (c) {
      c.id = (typeof c.id === "string" && c.id) ? c.id : uid();
      c.name = (typeof c.name === "string" && c.name.trim()) ? c.name.trim() : "未分类";
      c.color = sanitizeColor(c.color);
      if (!Array.isArray(c.projects)) c.projects = [];
      c.projects.forEach(function (p) {
        p.id = (typeof p.id === "string" && p.id) ? p.id : uid();
        p.name = (typeof p.name === "string" && p.name.trim()) ? p.name.trim() : "未命名项目";
        p.status = validStatus(p.status);
        ["summary", "done", "todo", "notes", "links", "env", "owner"].forEach(function (k) {
          p[k] = (typeof p[k] === "string") ? p[k] : String(p[k] == null ? "" : p[k]);
        });
        p.createdAt = p.createdAt || nowISO();
        p.updatedAt = p.updatedAt || p.createdAt;
      });
    });
    s.theme = s.theme === "light" ? "light" : "dark";
    return s;
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return normalizeState(JSON.parse(raw));
    } catch (e) { return defaultState(); }
  }

  var state = load();

  function save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {} }

  // ---------- element refs ----------
  function $(id) { return document.getElementById(id); }
  var el = {
    board: $("board"),
    search: $("search"),
    statusFilter: $("statusFilter"),
    themeBtn: $("themeBtn"),
    exportJsonBtn: $("exportJsonBtn"),
    exportMdBtn: $("exportMdBtn"),
    importBtn: $("importBtn"),
    importFile: $("importFile"),
    addCategoryBtn: $("addCategoryBtn"),
    addProjectBtn: $("addProjectBtn"),
    modal: $("modal"), modalTitle: $("modalTitle"), modalClose: $("modalClose"), modalCancel: $("modalCancel"),
    projectForm: $("projectForm"),
    f_id: $("f_id"), f_category: $("f_category"), f_status: $("f_status"), f_name: $("f_name"),
    f_summary: $("f_summary"), f_done: $("f_done"), f_todo: $("f_todo"), f_notes: $("f_notes"),
    f_links: $("f_links"), f_env: $("f_env"), f_owner: $("f_owner"),
    catModal: $("catModal"), catModalTitle: $("catModalTitle"), catModalClose: $("catModalClose"), catCancel: $("catCancel"),
    catForm: $("catForm"), c_id: $("c_id"), c_name: $("c_name"), c_color: $("c_color"),
    toast: $("toast")
  };

  // ---------- lookup helpers ----------
  function findCategoryIndex(cid) {
    for (var i = 0; i < state.categories.length; i++) if (state.categories[i].id === cid) return i;
    return -1;
  }
  function findProjectLocation(pid) {
    for (var ci = 0; ci < state.categories.length; ci++) {
      var c = state.categories[ci];
      for (var pi = 0; pi < c.projects.length; pi++) {
        if (c.projects[pi].id === pid) return { ci: ci, pi: pi, cat: c, proj: c.projects[pi] };
      }
    }
    return null;
  }
  function ensureUncategorized() {
    for (var i = 0; i < state.categories.length; i++) if (state.categories[i].name === "未分类") return state.categories[i];
    var c = { id: uid(), name: "未分类", color: "#64748b", projects: [] };
    state.categories.push(c);
    return c;
  }

  // ---------- render ----------
  function matchProject(p, q, sf) {
    if (sf && p.status !== sf) return false;
    if (!q) return true;
    var hay = (p.name + " " + p.summary + " " + p.done + " " + p.todo + " " + p.notes + " " + p.links + " " + p.env + " " + p.owner).toLowerCase();
    return hay.indexOf(q) >= 0;
  }

  function detailSec(title, val) {
    if (!val || !val.trim()) return "";
    return '<div><p class="pc-sec-title">' + title + '</p><p class="pc-sec-body">' + esc(val) + '</p></div>';
  }
  function linksSec(val) {
    if (!val || !val.trim()) return "";
    var parts = val.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) return "";
    var body = parts.map(function (u) {
      if (/^https?:\/\//i.test(u)) {
        return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(u) + '</a>';
      }
      return esc(u);
    }).join("<br/>");
    return '<div><p class="pc-sec-title">关键文件 / 链接</p><p class="pc-sec-body pc-links">' + body + '</p></div>';
  }

  function projectCard(cat, p) {
    var st = STATUS[p.status] || STATUS.ongoing;
    var h = "";
    h += '<article class="pcard" style="--dot:' + cat.color + '">';
    h += '  <div class="pc-top"><div class="pc-name">' + esc(p.name) + '</div><span class="badge ' + st.cls + '">' + st.label + '</span></div>';
    if (p.summary && p.summary.trim()) h += '  <div class="pc-summary">' + esc(p.summary) + '</div>';
    var meta = '<span>🕒 ' + fmtDate(p.updatedAt) + '</span>';
    if (p.owner && p.owner.trim()) meta = '<span>👤 ' + esc(p.owner) + '</span>' + meta;
    h += '  <div class="pc-meta">' + meta + '</div>';
    h += '  <div class="pc-detail">';
    h += detailSec("已完成 / 当前进度", p.done);
    h += detailSec("待办 / 下一步", p.todo);
    h += detailSec("注意事项 / 坑", p.notes);
    h += linksSec(p.links);
    h += detailSec("运行环境 / 依赖", p.env);
    h += '  </div>';
    h += '  <div class="pc-actions">';
    h += '    <button class="btn ghost" data-act="toggle" data-pid="' + p.id + '">详情</button>';
    h += '    <button class="btn ghost" data-act="copy" data-cid="' + cat.id + '" data-pid="' + p.id + '">复制交接卡</button>';
    h += '    <button class="btn ghost" data-act="edit" data-cid="' + cat.id + '" data-pid="' + p.id + '">编辑</button>';
    h += '    <button class="btn ghost danger" data-act="del" data-pid="' + p.id + '">删除</button>';
    h += '  </div>';
    h += '</article>';
    return h;
  }

  function categorySection(cat, matched, isFiltering) {
    var h = "";
    h += '<section class="category">';
    h += '  <div class="cat-head">';
    h += '    <span class="cat-dot" style="background:' + cat.color + '"></span>';
    h += '    <span class="cat-name">' + esc(cat.name) + '</span>';
    h += '    <span class="cat-count">' + cat.projects.length + '</span>';
    h += '    <div class="cat-actions">';
    h += '      <button class="icon-btn" data-act="editcat" data-cid="' + cat.id + '" title="重命名 / 改颜色">✎</button>';
    h += '      <button class="icon-btn" data-act="delcat" data-cid="' + cat.id + '" title="删除分类">🗑</button>';
    h += '    </div>';
    h += '    <button class="btn ghost cat-add" data-act="addproj" data-cid="' + cat.id + '">＋ 项目</button>';
    h += '  </div>';
    h += '  <div class="grid">';
    if (matched.length) {
      matched.forEach(function (p) { h += projectCard(cat, p); });
    } else {
      h += '<div class="empty-cat">' + (isFiltering ? "没有匹配的项目" : "还没有交接项目，点右上「＋ 项目」添加") + '</div>';
    }
    h += '  </div>';
    h += '</section>';
    return h;
  }

  function renderBoard() {
    var q = (el.search.value || "").trim().toLowerCase();
    var sf = el.statusFilter.value;
    var isFiltering = !!(q || sf);
    var html = "";
    state.categories.forEach(function (cat) {
      var matched = cat.projects.filter(function (p) { return matchProject(p, q, sf); });
      if (isFiltering && matched.length === 0) return;
      html += categorySection(cat, matched, isFiltering);
    });
    if (!state.categories.length) {
      html = '<div class="empty-board"><b>欢迎使用交接工作区</b><br/>先创建一个分类，再添加要交接的项目，把关键信息写清楚，' +
        '换人 / 换 Agent / 换电脑时都能快速接手。<br/><br/><button class="btn primary" data-act="firstcat">＋ 创建第一个分类</button></div>';
    }
    el.board.innerHTML = html;
  }

  function fillCategoryOptions() {
    el.f_category.innerHTML = state.categories.map(function (c) {
      return '<option value="' + c.id + '">' + esc(c.name) + '</option>';
    }).join("");
  }

  // ---------- modal helpers ----------
  function showModal(m) { m.hidden = false; m.style.display = "flex"; }
  function hideModal(m) { m.hidden = true; m.style.display = "none"; }

  // ---------- project modal ----------
  function openProjectModal(cid, pid) {
    if (!state.categories.length) { openCatModal(); toast("请先创建一个分类"); return; }
    fillCategoryOptions();
    if (pid) {
      var loc = findProjectLocation(pid); if (!loc) return;
      el.modalTitle.textContent = "编辑交接项目";
      el.f_id.value = loc.proj.id;
      el.f_category.value = loc.cat.id;
      el.f_status.value = loc.proj.status;
      el.f_name.value = loc.proj.name;
      el.f_summary.value = loc.proj.summary;
      el.f_done.value = loc.proj.done;
      el.f_todo.value = loc.proj.todo;
      el.f_notes.value = loc.proj.notes;
      el.f_links.value = loc.proj.links;
      el.f_env.value = loc.proj.env;
      el.f_owner.value = loc.proj.owner;
    } else {
      el.modalTitle.textContent = "新增交接项目";
      el.projectForm.reset();
      el.f_id.value = "";
      el.f_status.value = "ongoing";
      if (cid && findCategoryIndex(cid) >= 0) el.f_category.value = cid;
    }
    showModal(el.modal);
    el.f_name.focus();
  }

  el.projectForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = el.f_name.value.trim();
    if (!name) { el.f_name.focus(); return; }
    var targetCi = findCategoryIndex(el.f_category.value);
    if (targetCi < 0) targetCi = state.categories.length - 1;
    var now = nowISO();
    var id = el.f_id.value;
    if (id) {
      var loc = findProjectLocation(id);
      if (loc) {
        var p = loc.proj;
        p.name = name;
        p.status = validStatus(el.f_status.value);
        p.summary = el.f_summary.value;
        p.done = el.f_done.value;
        p.todo = el.f_todo.value;
        p.notes = el.f_notes.value;
        p.links = el.f_links.value;
        p.env = el.f_env.value;
        p.owner = el.f_owner.value;
        p.updatedAt = now;
        if (loc.cat.id !== el.f_category.value && targetCi >= 0) {
          loc.cat.projects.splice(loc.pi, 1);
          state.categories[targetCi].projects.push(p);
        }
      }
    } else {
      state.categories[targetCi].projects.push({
        id: uid(), name: name, status: validStatus(el.f_status.value),
        summary: el.f_summary.value, done: el.f_done.value, todo: el.f_todo.value,
        notes: el.f_notes.value, links: el.f_links.value, env: el.f_env.value, owner: el.f_owner.value,
        createdAt: now, updatedAt: now
      });
    }
    save(); hideModal(el.modal); renderBoard(); toast("已保存 ✅");
  });

  // ---------- category modal ----------
  function openCatModal(cid) {
    el.catForm.reset();
    if (cid) {
      var ci = findCategoryIndex(cid); if (ci < 0) return;
      el.catModalTitle.textContent = "编辑分类";
      el.c_id.value = cid;
      el.c_name.value = state.categories[ci].name;
      el.c_color.value = sanitizeColor(state.categories[ci].color);
    } else {
      el.catModalTitle.textContent = "新增分类";
      el.c_id.value = "";
      el.c_color.value = "#6366f1";
    }
    showModal(el.catModal);
    el.c_name.focus();
  }

  el.catForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = el.c_name.value.trim();
    if (!name) { el.c_name.focus(); return; }
    var color = sanitizeColor(el.c_color.value);
    var id = el.c_id.value;
    if (id) {
      var ci = findCategoryIndex(id);
      if (ci >= 0) { state.categories[ci].name = name; state.categories[ci].color = color; }
    } else {
      state.categories.push({ id: uid(), name: name, color: color, projects: [] });
    }
    save(); hideModal(el.catModal); renderBoard(); toast("分类已保存 ✅");
  });

  // ---------- delete project (with undo) ----------
  function deleteProject(pid) {
    var loc = findProjectLocation(pid); if (!loc) return;
    var removed = loc.cat.projects.splice(loc.pi, 1)[0];
    save(); renderBoard();
    toast("已删除「" + removed.name + "」", { label: "撤销", fn: function () {
      var cat = findCategoryIndex(loc.cat.id) >= 0 ? state.categories[findCategoryIndex(loc.cat.id)] : ensureUncategorized();
      cat.projects.splice(Math.min(loc.pi, cat.projects.length), 0, removed);
      save(); renderBoard(); toast("已恢复");
    } });
  }

  // ---------- delete category (move projects to 未分类, with undo) ----------
  function deleteCategory(cid) {
    var ci = findCategoryIndex(cid); if (ci < 0) return;
    var cat = state.categories[ci];
    var moved = cat.projects.slice();
    var target = ensureUncategorized();
    var targetWasNew = target.projects.length === 0 && state.categories.indexOf(target) === state.categories.length - 1;
    moved.forEach(function (p) { target.projects.push(p); });
    state.categories.splice(ci, 1);
    save(); renderBoard();
    toast("已删除分类「" + cat.name + "」" + (moved.length ? "，项目已移至未分类" : ""), { label: "撤销", fn: function () {
      target.projects = target.projects.filter(function (p) { return moved.indexOf(p) < 0; });
      if (targetWasNew) {
        var ti = state.categories.indexOf(target);
        if (ti >= 0 && target.projects.length === 0) state.categories.splice(ti, 1);
      }
      state.categories.splice(Math.min(ci, state.categories.length), 0, cat);
      save(); renderBoard(); toast("已恢复");
    } });
  }

  // ---------- copy / export / import ----------
  function buildMarkdown(catName, p) {
    var b = [];
    b.push("# 交接：" + p.name);
    b.push("- 分类：" + catName);
    b.push("- 状态：" + ((STATUS[p.status] || {}).label || p.status));
    if (p.owner && p.owner.trim()) b.push("- 负责人：" + p.owner.trim());
    b.push("- 更新时间：" + fmtDate(p.updatedAt));
    b.push("");
    function sec(title, val) { if (val && val.trim()) { b.push("## " + title); b.push(val.trim()); b.push(""); } }
    sec("摘要", p.summary);
    sec("已完成 / 当前进度", p.done);
    sec("待办 / 下一步", p.todo);
    sec("注意事项 / 坑", p.notes);
    sec("关键文件 / 链接", p.links);
    sec("运行环境 / 依赖", p.env);
    return b.join("\n");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta); resolve();
    });
  }

  function copyProject(cid, pid) {
    var loc = findProjectLocation(pid); if (!loc) return;
    var md = buildMarkdown(loc.cat.name, loc.proj);
    Promise.resolve(copyText(md)).then(function () { toast("已复制「" + loc.proj.name + "」交接卡，可直接粘贴给 Agent ✅"); })
      .catch(function () { toast("复制失败，请手动选择文本"); });
  }

  function download(filename, content, type) {
    var blob = new Blob([content], { type: type || "text/plain" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function dateStamp() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, "0"); }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  }

  el.exportJsonBtn.addEventListener("click", function () {
    download("handover-data-" + dateStamp() + ".json", JSON.stringify(state, null, 2), "application/json");
    toast("已导出全部数据（JSON）📁");
  });
  el.exportMdBtn.addEventListener("click", function () {
    var parts = ["# 交接工作区 · 全部交接信息", "导出时间：" + fmtDate(nowISO()), ""];
    state.categories.forEach(function (cat) {
      if (!cat.projects.length) return;
      parts.push("## 分类：" + cat.name);
      parts.push("");
      cat.projects.forEach(function (p) { parts.push(buildMarkdown(cat.name, p)); parts.push("\n---\n"); });
    });
    download("handover-all-" + dateStamp() + ".md", parts.join("\n"), "text/markdown");
    toast("已导出全部交接信息（Markdown）📄");
  });
  el.importBtn.addEventListener("click", function () { el.importFile.click(); });
  el.importFile.addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result);
        if (!data || !Array.isArray(data.categories)) throw new Error("bad");
        var hasData = state.categories.some(function (c) { return c.projects.length > 0; });
        if (hasData && typeof window.confirm === "function" && !window.confirm("导入将覆盖当前全部数据，确定？")) { el.importFile.value = ""; return; }
        state = normalizeState(data);
        save(); applyTheme(); renderBoard(); toast("数据导入成功 ✅");
      } catch (err) { toast("文件格式不对，导入失败 ❌"); }
    };
    reader.readAsText(f); el.importFile.value = "";
  });

  // ---------- toast ----------
  var toastTimer = null;
  function toast(msg, action) {
    el.toast.innerHTML = "";
    var span = document.createElement("span");
    span.textContent = msg;
    el.toast.appendChild(span);
    if (action && action.label && typeof action.fn === "function") {
      var b = document.createElement("button");
      b.className = "toast-action";
      b.textContent = action.label;
      b.addEventListener("click", function () { el.toast.classList.remove("show"); action.fn(); });
      el.toast.appendChild(b);
    }
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove("show"); }, action ? 6000 : 2600);
  }

  // ---------- theme ----------
  function applyTheme() {
    document.body.classList.toggle("light", state.theme === "light");
    document.body.classList.toggle("dark", state.theme !== "light");
    el.themeBtn.textContent = state.theme === "light" ? "☀️" : "🌙";
  }
  el.themeBtn.addEventListener("click", function () {
    state.theme = state.theme === "light" ? "dark" : "light";
    save(); applyTheme();
  });

  // ---------- events ----------
  el.board.addEventListener("click", function (e) {
    var t = e.target;
    var act = t.closest("[data-act]");
    if (!act) return;
    var action = act.getAttribute("data-act");
    var cid = act.getAttribute("data-cid");
    var pid = act.getAttribute("data-pid");
    if (action === "toggle") {
      var card = t.closest(".pcard");
      card.classList.toggle("open");
      act.textContent = card.classList.contains("open") ? "收起详情" : "详情";
    } else if (action === "copy") {
      copyProject(cid, pid);
    } else if (action === "edit") {
      openProjectModal(cid, pid);
    } else if (action === "del") {
      deleteProject(pid);
    } else if (action === "addproj") {
      openProjectModal(cid, null);
    } else if (action === "editcat") {
      openCatModal(cid);
    } else if (action === "delcat") {
      deleteCategory(cid);
    } else if (action === "firstcat") {
      openCatModal();
    }
  });

  el.search.addEventListener("input", renderBoard);
  el.statusFilter.addEventListener("change", renderBoard);
  el.addProjectBtn.addEventListener("click", function () { openProjectModal(null, null); });
  el.addCategoryBtn.addEventListener("click", function () { openCatModal(); });

  el.modalClose.addEventListener("click", function () { hideModal(el.modal); });
  el.modalCancel.addEventListener("click", function () { hideModal(el.modal); });
  el.catModalClose.addEventListener("click", function () { hideModal(el.catModal); });
  el.catCancel.addEventListener("click", function () { hideModal(el.catModal); });
  el.modal.addEventListener("click", function (e) { if (e.target === el.modal) hideModal(el.modal); });
  el.catModal.addEventListener("click", function (e) { if (e.target === el.catModal) hideModal(el.catModal); });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (!el.modal.hidden) hideModal(el.modal);
      if (!el.catModal.hidden) hideModal(el.catModal);
    }
  });

  // ---------- init ----------
  applyTheme();
  renderBoard();
})();
