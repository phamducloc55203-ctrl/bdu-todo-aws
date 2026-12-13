const API_URL = (window.API_URL || "/api").replace(/\/+$/, "");
const API = `${API_URL}/todos`;

let todos = [];
let loading = true;
let editingId = null;

const $ = (id) => document.getElementById(id);
const listEl = $("list");
const errorEl = $("error");
const addForm = $("add-form");
const addImage = $("add-image");
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const imageUrls = new Map();

async function request(url, options = {}) {
  const headers = options.body instanceof FormData ? {} : { "Content-Type": "application/json" };
  const res = await fetch(url, { headers, ...options });
  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = ": " + body.detail;
    } catch {}
    throw new Error(`Lỗi ${res.status}${detail}`);
  }
  return res.status === 204 ? null : res.json();
}

function setError(msg) {
  errorEl.textContent = msg;
  errorEl.hidden = !msg;
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const c of children) node.append(c);
  return node;
}

function parseProfile(title) {
  const parts = title.split("|").map((s) => s.trim());
  if (parts.length >= 2) {
    return { name: parts[0], details: parts.slice(1) };
  }
  return { name: title, details: [] };
}

function updateStats() {
  const total = todos.length;
  const approved = todos.filter((t) => t.done).length;
  $("stat-total").textContent = total;
  $("stat-approved").textContent = approved;
  $("stat-pending").textContent = total - approved;
  $("stat-images").textContent = imageUrls.size;
}

function render() {
  updateStats();
  $("loading").hidden = !loading;

  const q = ($("search-input")?.value || "").trim().toLowerCase();
  const statusFilter = $("filter-status")?.value || "all";

  const filtered = todos.filter((t) => {
    if (statusFilter === "approved" && !t.done) return false;
    if (statusFilter === "pending" && t.done) return false;
    if (q && !t.title.toLowerCase().includes(q)) return false;
    return true;
  });

  $("empty").hidden = loading || filtered.length > 0 || !errorEl.hidden;

  let editInput = null;
  listEl.replaceChildren(
    ...filtered.map((t) => {
      const li = el("li", { className: t.done ? "done" : "" });

      if (editingId === t.id) {
        const input = el("input", { value: t.title, maxLength: 255 });
        input.addEventListener("keydown", (e) => e.key === "Escape" && cancelEdit());
        const form = el("form", { className: "edit" }, [
          input,
          el("button", { type: "submit", textContent: "Lưu" }),
          el("button", { type: "button", className: "secondary", textContent: "Hủy", onclick: cancelEdit }),
        ]);
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          saveEdit(t, input.value);
        });
        li.append(form);
        editInput = input;
        return li;
      }

      const info = parseProfile(t.title);
      const badge = el("span", {
        className: `badge ${t.done ? "badge-ok" : "badge-wait"}`,
        textContent: t.done ? "Đã duyệt" : "Chờ duyệt",
      });
      const head = el("div", { className: "card-head" }, [
        el("span", { className: "record-id", textContent: `#HS-${String(t.id).padStart(3, "0")}` }),
        el("span", { className: "record-name", textContent: info.name }),
        badge,
      ]);
      const meta = el(
        "div",
        { className: "card-meta" },
        info.details.map((d) => el("span", { textContent: d }))
      );
      const main = el("div", { className: "card-main" }, info.details.length ? [head, meta] : [head]);

      const proofUrl = t.image_key && imageUrls.get(t.image_key);
      const proof = proofUrl
        ? [
            el("a", { href: proofUrl, target: "_blank", rel: "noopener", className: "proof", title: "Xem tài liệu minh chứng" }, [
              el("img", { src: proofUrl, alt: "Minh chứng: " + info.name, loading: "lazy" }),
            ]),
          ]
        : [];

      li.append(
        main,
        ...proof,
        el("div", { className: "actions" }, [
          el("button", {
            className: t.done ? "secondary" : "ok",
            textContent: t.done ? "Hủy duyệt" : "Duyệt hồ sơ",
            onclick: () => toggle(t),
          }),
          el("button", { className: "secondary", textContent: "Sửa", onclick: () => startEdit(t) }),
          el("button", { className: "del", textContent: "Xóa", onclick: () => remove(t.id) }),
        ])
      );
      return li;
    })
  );
  if (editInput) editInput.focus();
}

async function checkHealth() {
  try {
    await request(`${API_URL}/health`);
    $("sys-status").textContent = "● Hệ thống sẵn sàng (RDS + S3)";
  } catch {
    $("sys-status").textContent = "○ Mất kết nối Backend";
  }
}

async function load() {
  try {
    setError("");
    todos = await request(API);
  } catch (e) {
    setError("Không tải được danh sách hồ sơ từ Backend (" + e.message + ")");
  } finally {
    loading = false;
    render();
  }
}

addForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("f-name").value.trim();
  const cccd = $("f-cccd").value.trim();
  const phone = $("f-phone").value.trim();
  const major = $("f-major").value;
  const method = $("f-method").value;
  const score = $("f-score").value.trim();
  if (!name || !cccd || !phone || !score) return;

  const title = `${name} | CCCD: ${cccd} | SĐT: ${phone} | Ngành: ${major} | ${method} | Điểm: ${score}`.slice(0, 255);
  const body = new FormData();
  body.append("title", title);
  const file = addImage.files[0];
  if (file) body.append("image", file);

  $("add-btn").disabled = true;
  try {
    setError("");
    const created = await request(API, { method: "POST", body });
    todos = [created, ...todos];
    addForm.reset();
    clearPickedImage();
    render();
    if (created.image_key) loadImages();
  } catch (e) {
    setError(e.message);
  } finally {
    $("add-btn").disabled = false;
  }
});

$("search-input").addEventListener("input", render);
$("filter-status").addEventListener("change", render);

function clearPickedImage() {
  addImage.value = "";
  $("add-image-name").textContent = "Chưa chọn ảnh (tối đa 5 MB)";
  $("add-image-clear").hidden = true;
}

addImage.addEventListener("change", () => {
  const file = addImage.files[0];
  if (!file) return clearPickedImage();
  if (file.size > MAX_IMAGE_BYTES) {
    clearPickedImage();
    return setError("Ảnh vượt quá 5 MB, hãy chọn ảnh nhỏ hơn.");
  }
  setError("");
  $("add-image-name").textContent = file.name;
  $("add-image-clear").hidden = false;
});

$("add-image-clear").addEventListener("click", clearPickedImage);

async function update(id, changes) {
  try {
    const updated = await request(`${API}/${id}`, {
      method: "PATCH",
      body: JSON.stringify(changes),
    });
    todos = todos.map((t) => (t.id === id ? updated : t));
    render();
    return true;
  } catch (e) {
    setError(e.message);
    render();
    return false;
  }
}

function toggle(todo) { update(todo.id, { done: !todo.done }); }
function startEdit(todo) { editingId = todo.id; render(); }
function cancelEdit() { editingId = null; render(); }

async function saveEdit(todo, value) {
  const text = value.trim();
  if (!text) return;
  if (text === todo.title || (await update(todo.id, { title: text }))) {
    cancelEdit();
  }
}

async function remove(id) {
  try {
    await request(`${API}/${id}`, { method: "DELETE" });
    todos = todos.filter((t) => t.id !== id);
    render();
  } catch (e) {
    setError(e.message);
  }
}

const IMAGE_POLL_MS = 5000;
const galleryEl = $("gallery");
const shown = new Map();

function syncImages(images) {
  const keys = new Set(images.map((i) => i.key));
  const changed = keys.size !== imageUrls.size || images.some((i) => !imageUrls.has(i.key));
  imageUrls.clear();
  for (const img of images) imageUrls.set(img.key, img.url);
  if (changed && editingId === null) render();
  else updateStats();

  for (const [key, node] of shown) {
    if (!keys.has(key)) {
      node.remove();
      shown.delete(key);
    }
  }
  for (const img of images) {
    if (shown.has(img.key)) continue;
    const node = el("figure", {}, [
      el("img", { src: img.url, alt: img.name, loading: "lazy" }),
      el("figcaption", { textContent: img.name }),
    ]);
    shown.set(img.key, node);
    galleryEl.append(node);
  }
  $("gallery-title").textContent = `Tài liệu minh chứng trên Amazon S3 (${images.length})`;
  $("gallery-empty").hidden = images.length > 0;
}

async function loadImages() {
  try {
    syncImages(await request(`${API_URL}/images`));
    $("gallery-error").hidden = true;
  } catch (e) {
    $("gallery-error").textContent = "Không tải được danh sách tài liệu (" + e.message + ")";
    $("gallery-error").hidden = false;
  }
}

checkHealth();
render();
load();
loadImages();
setInterval(() => document.hidden || loadImages(), IMAGE_POLL_MS);
document.addEventListener("visibilitychange", () => document.hidden || loadImages());
