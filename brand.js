// Markalar (AI Studyo "Marka" sekmesi): marka secimi, Instagram baglantisi, marka kiti + urun katalogu;
// "Icerik" sekmesinde secili markanin urunleri ve hizli fikirleri.
// Veri sunucuda (data/brand.json); AI her videoda secili markanin kitini, urununu, logosunu ve kapanis kartini kullanir.
// Instagram baglantisi tektir (ayni Facebook hesabi); video, markanin Instagram adiyla eslesen hesaba yuklenir.
import { $, API, api, el, toast, uid, url } from "./api.js";
import { confirmBox } from "./dialog.js";
import { openMedia } from "./ui.js";
import { openPainter } from "./painter.js";
import { SOC_PATH } from "./soclogo.js";

let brands = [];
let ideas = {};
let palette = []; // klasik 3B yazici renkleri [[ad, hex]] (sunucudan)
let ig = null; // /api/instagram/status
let fb = null; // /api/facebook/status
let tt = null; // /api/tiktok/status
let ttPending = false;
let yt = null; // /api/youtube/status
let ytPending = false; // Google izin sekmesi acildi: geri donulunce durum tazelenir
let pn = null; // /api/pinterest/status
let pnPending = false;
let pnBoards = null; // { brand, list } secili markanin hesabindaki panolar (istenince yuklenir)
let th = null; // /api/threads/status
let thPending = false;
let xs = null; // /api/x/status
let xPending = false;
let mc = null; // /api/mecra/status: Bluesky, Telegram, LinkedIn (ortak)
let mcPending = false;
let ctx = null; // { opts, save, setPrompt, onChange }
let pickFor = null; // Drive'dan gelen gorselin ekleneceği yer: { kind: "logo" } | { kind: "product", product }
const drafts = {}; // marka id -> kaydedilmemis duzenleme
let exportPick = ""; // disa aktar penceresinde secilen marka

const FIELDS = [
  ["name", "Marka adı"], ["tagline", "Slogan"], ["site", "Web sitesi"], ["handle", "Instagram"],
  ["whatsapp", "WhatsApp"], ["cta", "Kapanış çağrısı (CTA)"], ["audience", "Hedef kitle"], ["tone", "Anlatım tonu"],
  ["hashtags", "Marka etiketleri"],
];
const DEFAULT_COLORS = ["#1E293B", "#3B82F6", "#F8F9FB"];

const clone = (o) => JSON.parse(JSON.stringify(o));
const byId = (id) => brands.find((b) => b.id === id);
const curId = () => (byId(ctx?.opts.brand) ? ctx.opts.brand : brands[0]?.id || "");
// eski ayarlarda marka true/false idi: gecerli bir marka ve satista olan urun secili olsun
function normalize() {
  if (!ctx || !brands.length) return;
  let dirty = false;
  if (!byId(ctx.opts.brand)) {
    ctx.opts.brand = brands[0].id;
    dirty = true;
  }
  const cur = byId(ctx.opts.brand);
  if (ctx.opts.product && !cur?.products?.some((p) => p.id === ctx.opts.product)) {
    ctx.opts.product = "";
    dirty = true;
  }
  if (dirty) ctx.save();
}
const draftOf = (id) => {
  if (!drafts[id] && byId(id)) drafts[id] = clone(byId(id));
  return drafts[id];
};

export const getBrand = () => byId(curId()) || null;

// Secili (ya da verilen) markanin Instagram durumu: { id, name, handle, connected, linked, username, expires }
export function igTarget(id = curId()) {
  const b = byId(id);
  const s = ig?.brands?.find((x) => x.id === id);
  return {
    id, name: b?.name || "", handle: b?.handle || "", connected: Boolean(ig?.connected),
    linked: Boolean(s?.linked), username: s?.username || "", expires: s?.expires ?? null, loaded: Boolean(ig),
  };
}

// Markanin Facebook sayfasi (Reels): ayni Meta token'i; linked = sayfa bagli ve pages_manage_posts izni var
export function fbTarget(id = curId()) {
  const s = fb?.brands?.find((x) => x.id === id);
  const pg = s?.page || null;
  return {
    id, name: byId(id)?.name || s?.name || "", connected: Boolean(fb?.connected), igOnly: Boolean(fb?.ig_only),
    page: pg, auto: s ? s.auto !== false : true, linked: Boolean(s?.linked), error: s?.error || "", loaded: Boolean(fb),
  };
}

export async function refreshFb(rescan = false) {
  try {
    fb = await api(`/api/facebook/status${rescan ? "?refresh=1" : ""}`);
  } catch (e) {
    if (!fb) fb = { connected: false, brands: [] };
  }
  renderFb();
  ctx?.onChange?.();
  return fb;
}

function renderFb() {
  const box = $("#stFbBody");
  if (!box) return;
  box.textContent = "";
  const t = fbTarget();
  const line = (cls, text) => box.append(el("div", `st-ig-line ${cls}`, text));
  if (!fb) {
    line("", "Yükleniyor…");
  } else if (t.igOnly) {
    line("warn", "Yalnız Instagram token'ı bağlı. Facebook Reels için yukarıdan Facebook Login token'ı (EAA…) yapıştır.");
  } else if (!t.connected) {
    line("warn", "Facebook sayfası bağlı değil. Yukarıdan Instagram/Meta token'ını bağlayınca otomatik algılanır.");
  } else if (!t.page) {
    line("warn", `${t.name} Instagram hesabına bağlı bir Facebook Sayfası bulunamadı.`);
  } else if (t.error) {
    line("warn", `${t.page.name}: ${t.error}`);
  } else {
    const p = t.page;
    const handle = p.username ? ` (facebook.com/${p.username})` : "";
    line("ok", `✓ ${t.name} videoları ${p.name}${handle} Facebook sayfasına Reels olarak yüklenir.`);
  }
  if (t.page && t.linked) {
    const lab = el("label", "st-yt-auto");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = t.auto;
    cb.onchange = async () => {
      try {
        fb = await api("/api/facebook/brand", { method: "POST", body: { brand: t.id, auto: cb.checked } });
        toast(cb.checked ? "Instagram'a giden videolar Facebook Reels'e de yüklenecek" : "Otomatik Facebook yüklemesi kapatıldı");
      } catch (e) {
        toast(e.message, 4000);
      }
      renderFb();
      ctx?.onChange?.();
    };
    lab.append(cb, document.createTextNode("Instagram'a giden her video (otomatik Reels dahil) aynı anda Facebook Reels olarak da yüklensin"));
    box.append(lab);
  }
  const acts = el("div", "st-ig-acts");
  const go = el("button", "btn ghost sm", "Meta token'ını düzenle (Instagram)");
  go.type = "button";
  go.onclick = () => openSocial("ig");
  acts.append(go);
  box.append(el("div", "st-ig-line", "Facebook Reels, Instagram'la aynı Meta token'ını kullanır; ayrı anahtar gerekmez."), acts);
  renderSocialHub();
}

// Markanin TikTok hesabi: linked = hesap bagli ve belirteci gecerli
export function ttTarget(id = curId()) {
  const s = tt?.brands?.find((x) => x.id === id);
  const acc = s?.account || null;
  return {
    id, name: byId(id)?.name || s?.name || "", configured: Boolean(tt?.configured), account: acc,
    auto: s ? s.auto !== false : true, mode: s?.mode || "inbox",
    linked: Boolean(acc && !acc.error), loaded: Boolean(tt),
  };
}

export async function refreshTt() {
  try {
    tt = await api("/api/tiktok/status");
  } catch (e) {
    if (!tt) tt = { configured: false, brands: [] };
  }
  renderTt();
  ctx?.onChange?.();
  return tt;
}

const TT_SCOPES = [
  ["user.info.basic", "Giriş (Login Kit, zorunlu)"],
  ["video.upload", "Taslağa gönder (Content Posting API)"],
  ["video.publish", "Doğrudan yayın (yalnız Content Posting API › Direct Post açıksa; Doğrudan Yayın modunda kendiliğinden istenir)"],
  ["user.info.profile", "Kullanıcı adı (Display API)"],
  ["user.info.stats", "Takipçi/beğeni (Display API)"],
  ["video.list", "Video izlenmeleri (Display API)"],
];

async function ttSave(v) {
  try {
    tt = await api("/api/tiktok/config", { method: "POST", body: { client_key: v.ck, client_secret: v.cs } });
    toast("TikTok anahtarları kaydedildi");
  } catch (e) {
    toast(e.message, 5000);
  }
  renderTt();
}

export async function linkTiktok(id = curId()) {
  if (!tt?.configured) {
    openSocial("tt");
    toast("Önce TikTok Client Key ve Client Secret'ı gir");
    return;
  }
  const w = window.open("", "_blank");
  try {
    const { url: u } = await api("/api/tiktok/auth", { method: "POST", body: { brand: id } });
    ttPending = true;
    if (w) w.location.href = u;
    else location.href = u;
  } catch (e) {
    if (w) w.close();
    toast(e.message, 5000);
  }
}

window.addEventListener("message", (e) => {
  if (e.data?.type === "tiktok:linked") { ttPending = false; refreshTt(); }
});
window.addEventListener("focus", () => {
  if (ttPending) { ttPending = false; refreshTt(); }
});

function renderTt() {
  const box = $("#stTtBody");
  if (!box) return;
  box.textContent = "";
  const t = ttTarget();
  const line = (cls, text) => box.append(el("div", `st-ig-line ${cls}`, text));
  if (!tt) {
    line("", "Yükleniyor…");
  } else if (!t.configured) {
    line("warn", "TikTok bağlı değil. Önce TikTok Developer (Sandbox/App) Client Key ve Client Secret gir, sonra hesabı bağla.");
  } else if (!t.account) {
    line("warn", `${t.name} için TikTok hesabı bağlı değil.`);
  } else if (t.account.error) {
    line("warn", t.account.error);
  } else {
    const a = t.account;
    const who = a.username ? `@${a.username}` : (a.display_name || "TikTok");
    const modeTxt = t.mode === "direct" ? "doğrudan yayınlanır" : "TikTok taslaklarına (Gelen Kutusu) gönderilir";
    line("ok", `✓ ${t.name} videoları ${who} hesabına ${modeTxt}.`);
  }
  if (t.account) {
    const lab = el("label", "st-yt-auto");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = t.auto;
    cb.onchange = async () => {
      try {
        tt = await api("/api/tiktok/brand", { method: "POST", body: { brand: t.id, auto: cb.checked } });
        toast(cb.checked ? "Instagram'a giden videolar TikTok'a da yüklenecek" : "Otomatik TikTok yüklemesi kapatıldı");
      } catch (e) {
        toast(e.message, 4000);
      }
      renderTt();
      ctx?.onChange?.();
    };
    lab.append(cb, document.createTextNode("Instagram'a giden her video (otomatik Reels dahil) aynı anda TikTok'a da yüklensin"));
    box.append(lab);

    const modeRow = el("div", "chips");
    for (const [mval, mlabel] of [["inbox", "Taslak (Gelen Kutusu)"], ["direct", "Doğrudan Yayın (Audit)"]]) {
      const chip = el("button", `chip${t.mode === mval ? " on" : ""}`, mlabel);
      chip.type = "button";
      chip.onclick = async () => {
        if (t.mode === mval) return;
        try {
          tt = await api("/api/tiktok/brand", { method: "POST", body: { brand: t.id, mode: mval } });
          toast(mval === "inbox" ? "TikTok modu: Taslak (Gelen Kutusu)" : "Doğrudan Yayın: TikTok'ta Direct Post'u açıp hesabı yeniden bağla (video.publish izni)", mval === "inbox" ? 2200 : 6000);
        } catch (e) {
          toast(e.message, 4000);
        }
        renderTt();
        ctx?.onChange?.();
      };
      modeRow.append(chip);
    }
    box.append(modeRow);
  }
  const acts = el("div", "st-ig-acts");
  const btn = (text, cls, fn) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    acts.append(b);
  };
  btn(t.account ? (t.account.error ? "Yeniden bağla" : "Hesabı değiştir") : "TikTok'u bağla", "btn sm", () => linkTiktok(t.id));
  if (t.account) {
    btn("Bağlantıyı kaldır", "btn ghost sm", async () => {
      const ok = await confirmBox({ title: "TikTok bağlantısı kaldırılsın mı?", text: `${t.name} videoları artık TikTok'a yüklenmez.`, ok: "Kaldır", cancel: "Vazgeç", danger: true });
      if (!ok) return;
      try {
        tt = await api("/api/tiktok/brand", { method: "POST", body: { brand: t.id, unlink: true } });
      } catch (e) {
        toast(e.message, 4000);
      }
      renderTt();
      ctx?.onChange?.();
    });
  }
  box.append(acts);
  if (tt) {
    keyBox(box, {
      open: !tt.configured,
      fields: [
        { key: "ck", label: "Client Key", value: tt.client_key || "", ph: "aw…" },
        { key: "cs", label: "Client Secret", secret: true, saved: tt.configured },
      ],
      notes: [["", "TikTok Login Kit Redirect URI olarak bunu ekle:"], ["mono", tt.redirect_uri || ""],
        ["", "Uygulama Sandbox'taysa bağlanacak TikTok hesabını Sandbox settings › Target users'a ekle; yoksa TikTok girişte “non_sandbox_target” hatası verir."]],
      save: ttSave,
      extra: tt.configured ? (d) => {
        // Istenen izinler: TikTok uygulamasinda tanimli olmayan izin istenirse giris "scope" hatasi verir
        const have = new Set(String(tt.scopes || "").split(",").map((x) => x.trim()).filter(Boolean));
        d.append(el("div", "field-head", "İstenecek izinler (TikTok uygulamasında ekli olanları işaretle)"));
        for (const [sc, label] of TT_SCOPES) {
          const lab = el("label", "st-yt-auto");
          const cb = el("input");
          cb.type = "checkbox";
          cb.checked = sc === "user.info.basic" || have.has(sc);
          cb.disabled = sc === "user.info.basic";
          cb.onchange = async () => {
            const on = TT_SCOPES.map(([k]) => k).filter((k) => k === "user.info.basic" || (k === sc ? cb.checked : have.has(k)));
            try {
              tt = await api("/api/tiktok/config", { method: "POST", body: { client_key: tt.client_key, client_secret: "", scopes: on.join(",") } });
              toast("İzinler kaydedildi; TikTok'u yeniden bağla");
            } catch (e) {
              toast(e.message, 5000);
            }
            renderTt();
          };
          lab.append(cb, document.createTextNode(`${label} · ${sc}`));
          d.append(lab);
        }
      } : null,
    });
  }
  renderSocialHub();
}

// Markanin YouTube kanali (Shorts): linked = kanal bagli ve belirteci gecerli
export function ytTarget(id = curId()) {
  const s = yt?.brands?.find((x) => x.id === id);
  const ch = s?.channel || null;
  return {
    id, name: byId(id)?.name || s?.name || "", configured: Boolean(yt?.configured), channel: ch,
    auto: s ? s.auto !== false : true, linked: Boolean(ch && !ch.error), loaded: Boolean(yt),
  };
}

export async function refreshYt() {
  try {
    yt = await api("/api/youtube/status");
  } catch (e) {
    if (!yt) yt = { configured: false, brands: [] };
  }
  renderYt();
  ctx?.onChange?.();
  return yt;
}

// Kimlik ve gizli anahtar tek kutuya birlikte (arada bosluk) ya da indirilen JSON olarak da yapistirilabilir:
// telefonda iki ayri kutu arasinda sekme degistirmek kutuyu kapatabiliyor
const YT_ID_RE = /\d+-[0-9a-z]+\.apps\.googleusercontent\.com/;
const YT_SEC_RE = /GOCSPX-[A-Za-z0-9_-]+/;
async function ytSave(v) {
  const all = `${v.id} ${v.sec}`;
  const cid = (all.match(YT_ID_RE) || [v.id])[0];
  const sec = (all.match(YT_SEC_RE) || [v.sec])[0];
  try {
    yt = await api("/api/youtube/config", { method: "POST", body: { client_id: cid, client_secret: sec } });
    toast("OAuth istemcisi kaydedildi");
  } catch (e) {
    toast(e.message, 5000);
  }
  renderYt();
}

// Google izin sayfasi yeni sekmede acilir (acilir pencere engeline takilmasin diye sekme tiklamada acilir, adresi sonra
// verilir); donus sayfasi kanali kaydeder, bu sekmeye donulunce durum tazelenir
export async function linkYoutube(id = curId()) {
  if (!yt?.configured) {
    openSocial("yt");
    toast("Önce Google OAuth istemcisinin Client ID ve secret'ını gir");
    return;
  }
  const w = window.open("", "_blank");
  try {
    const { url: u } = await api("/api/youtube/auth", { method: "POST", body: { brand: id } });
    ytPending = true;
    if (w) w.location.href = u;
    else location.href = u;
  } catch (e) {
    if (w) w.close();
    toast(e.message, 5000);
  }
}

window.addEventListener("message", (e) => {
  if (e.data?.type === "youtube:linked") { ytPending = false; refreshYt(); }
});
window.addEventListener("focus", () => {
  if (ytPending) { ytPending = false; refreshYt(); }
});

function renderYt() {
  const box = $("#stYtBody");
  if (!box) return;
  box.textContent = "";
  const t = ytTarget();
  const line = (cls, text) => box.append(el("div", `st-ig-line ${cls}`, text));
  if (!yt) {
    line("", "Yükleniyor…");
  } else if (!t.configured) {
    line("warn", "YouTube bağlı değil. Önce Google Cloud'da oluşturduğun OAuth istemcisini gir, sonra kanalı bağla.");
  } else if (!t.channel) {
    line("warn", `${t.name} için YouTube kanalı bağlı değil.`);
  } else if (t.channel.error) {
    line("warn", t.channel.error);
  } else {
    const c = t.channel;
    line("ok", `✓ ${t.name} videoları ${c.title}${c.handle ? ` (${c.handle})` : ""} kanalına Shorts olarak yüklenir.`);
  }
  if (t.channel) {
    const lab = el("label", "st-yt-auto");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = t.auto;
    cb.onchange = async () => {
      try {
        yt = await api("/api/youtube/brand", { method: "POST", body: { brand: t.id, auto: cb.checked } });
        toast(cb.checked ? "Instagram'a giden videolar YouTube'a da yüklenecek" : "Otomatik YouTube yüklemesi kapatıldı");
      } catch (e) {
        toast(e.message, 4000);
      }
      renderYt();
      ctx?.onChange?.();
    };
    lab.append(cb, document.createTextNode("Instagram'a giden her video (otomatik Reels dahil) aynı anda YouTube Shorts olarak da yüklensin"));
    box.append(lab);
  }
  const acts = el("div", "st-ig-acts");
  const btn = (text, cls, fn) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    acts.append(b);
  };
  btn(t.channel ? (t.channel.error ? "Yeniden bağla" : "Kanalı değiştir") : "YouTube'u bağla", "btn sm", () => linkYoutube(t.id));
  if (t.channel) {
    btn("Bağlantıyı kaldır", "btn ghost sm", async () => {
      const ok = await confirmBox({ title: "YouTube bağlantısı kaldırılsın mı?", text: `${t.name} videoları artık YouTube'a yüklenmez.`, ok: "Kaldır", cancel: "Vazgeç", danger: true });
      if (!ok) return;
      try {
        yt = await api("/api/youtube/brand", { method: "POST", body: { brand: t.id, unlink: true } });
      } catch (e) {
        toast(e.message, 4000);
      }
      renderYt();
      ctx?.onChange?.();
    });
  }
  box.append(acts);
  if (yt) {
    keyBox(box, {
      open: !yt.configured,
      fields: [
        { key: "id", label: "Client ID", value: yt.client_id || "", ph: "…apps.googleusercontent.com" },
        { key: "sec", label: "Client secret", secret: true, saved: yt.configured, ph: "GOCSPX-…" },
      ],
      notes: [["", "OAuth istemcisinde yetkili yönlendirme adresi olarak bunu ekle:"], ["mono", yt.redirect_uri || ""]],
      save: ytSave,
    });
  }
  renderSocialHub();
}

async function load(refresh = false) {
  try {
    const r = await api(`/api/brand${refresh ? "?refresh=1" : ""}`);
    brands = r.brands || [];
    ideas = r.ideas || {};
    palette = r.palette || [];
  } catch (e) {
    if (!brands.length) brands = [];
  }
}

export async function refreshBrand(force = false) {
  const prevJson = JSON.stringify(brands.map((b) => [b.id, (b.products || []).map((p) => [p.id, p.name, p.price])]));
  await load(force);
  normalize();
  const nextJson = JSON.stringify(brands.map((b) => [b.id, (b.products || []).map((p) => [p.id, p.name, p.price])]));
  if (force || prevJson !== nextJson) {
    for (const b of brands) {
      if (b.site_synced) drafts[b.id] = clone(b);
    }
    renderSwitch();
    keepOpen(renderEditor);
    renderQuick();
    ctx?.onChange?.();
  }
}

export async function refreshIg(rescan = false) {
  try {
    ig = await api(`/api/instagram/status${rescan ? "?refresh=1" : ""}`);
  } catch (e) {
    if (!ig) ig = { connected: false, brands: [] };
  }
  renderIg();
  renderExportBox();
  refreshFb(rescan);
  ctx?.onChange?.();
  return ig;
}

function input(label, value, onInput, { area = false, rows = 2, ph = "" } = {}) {
  const f = el("label", "field");
  f.append(el("div", "field-head", label));
  const i = el(area ? "textarea" : "input", "text-input");
  if (area) i.rows = rows;
  i.value = value || "";
  i.placeholder = ph;
  i.autocomplete = "off";
  i.oninput = () => onInput(i.value);
  f.append(i);
  return f;
}

function imageStrip(paths, onRemove, onAdd, label) {
  const row = el("div", "br-imgs");
  paths.forEach((p, i) => {
    const w = el("div", "br-img");
    const im = el("img");
    im.alt = "";
    im.src = url.thumb(p);
    const x = el("button", "br-x", "✕");
    x.type = "button";
    x.title = "Kaldır";
    x.onclick = () => onRemove(i);
    w.append(im, x);
    row.append(w);
  });
  const add = el("button", "br-add", label);
  add.type = "button";
  add.onclick = onAdd;
  row.append(add);
  return row;
}

function productCard(draft, p, rerender) {
  const d = el("details", "br-prod");
  const sum = el("summary", "", p.name || "Yeni ürün");
  d.append(sum);
  d.append(input("Ürün adı", p.name, (v) => { p.name = v; sum.textContent = v || "Yeni ürün"; }));
  const row = el("div", "st-row");
  row.append(input("Fiyat", p.price, (v) => { p.price = v; }, { ph: "289 TL" }),
    input("Bağlantı", p.url, (v) => { p.url = v; }, { ph: draft.site ? `${draft.site}/urun/…` : "site.com/urun/…" }));
  d.append(row);
  d.append(input("Kısa açıklama", p.desc, (v) => { p.desc = v; }, { area: true }));
  d.append(input("Öne çıkan özellikler (her satıra bir tane)", (p.features || []).join("\n"),
    (v) => { p.features = v.split("\n").map((x) => x.trim()).filter(Boolean); }, { area: true, rows: 4 }));
  const imgs = el("div", "field");
  imgs.append(el("div", "field-head", "Ürün görselleri"));
  imgs.append(imageStrip(p.images || [], (i) => { p.images.splice(i, 1); rerender(); },
    () => { pickFor = { kind: "product", product: p }; openMedia("image", "brand"); }, "+ Görsel"));
  d.append(imgs);
  d.append(partsSection(draft, p));
  if (!draft.site_synced) {
    const del = el("button", "btn danger sm", "Ürünü sil");
    del.type = "button";
    del.onclick = () => {
      draft.products = draft.products.filter((x) => x !== p);
      if (ctx.opts.product === p.id) { ctx.opts.product = ""; ctx.save(); }
      rerender();
    };
    d.append(del);
  }
  return d;
}

// ---- 3B model: urun basina 3MF (SolidWorks montaji) ya da tek parca STL; parca-parca renk, onizleme, onay ----
const dimText = (d) => `${d.map((x) => String(+Number(x).toFixed(1)).replace(".", ",")).join(" × ")} mm`;
const mb = (n) => String(+(n / 1048576).toFixed(1)).replace(".", ",");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// XMLHttpRequest: fetch yukleme ilerlemesini vermez. onProgress(oran 0-1); gonderim bitince sunucu dosyayi okur (oran 1)
function uploadModel(file, onProgress, prev = "") {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", `${API}/api/parts/upload?name=${encodeURIComponent(file.name)}&prev=${encodeURIComponent(prev)}`);
    x.withCredentials = true;
    x.setRequestHeader("content-type", "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      let body = null;
      try { body = JSON.parse(x.responseText); } catch (e) { /* govde yok */ }
      if (x.status >= 200 && x.status < 300 && body) return resolve(body);
      const msg = x.status === 413
        ? "Dosya en fazla 90 MB olabilir"
        : x.status >= 502
          ? "Sunucuya ulaşılamadı — sunucu kapalı veya bağlantı yok."
          : (body?.detail || `Yükleme başarısız (${x.status})`);
      reject(new Error(msg));
    };
    x.onerror = () => reject(new Error("Bağlantı koptu, yükleme tamamlanmadı. Tekrar dene."));
    x.ontimeout = () => reject(new Error("Yükleme zaman aşımına uğradı. Tekrar dene."));
    x.onabort = () => reject(new Error("Yükleme iptal edildi"));
    x.send(file);
  });
}

// Yukleme durumu urun kartinin disinda tutulur: kart yeniden cizilse (gorsel ekle, urun sil...) cubuk ve sonuc kaybolmasin.
const uploads = new Map(); // "marka/urun" -> { pct, text, err }
const views = new Map(); // "marka/urun" -> en son cizilen bolum { paint, bar }

function partsSection(draft, p) {
  const key = `${draft.id}/${p.id}`;
  const sec = el("div", "field pt-sec");
  sec.append(el("div", "field-head", "3B model (3MF)"));
  const body = el("div", "pt-body");
  const status = el("div", "pt-status");
  const touch = () => { p._dirty = true; paintStatus(); };
  const imgs = new Map(); // parca anahtari -> resim kutusu
  const view = { paint: () => paintBody(), bar: () => paintUp() };
  views.set(key, view);
  const live = () => views.get(key) === view;

  function paintStatus() {
    const m = p.model;
    status.hidden = !m;
    if (!m) return;
    const st = p.model3d?.state;
    status.className = "pt-status";
    if (!p._dirty && st === "approved") {
      status.classList.add("ok");
      status.textContent = "✓ Model kayıtlı. AI videolarda bu hazır modeli kullanır, yeniden kurmaz.";
    } else if (p._dirty || st === "stale") {
      status.classList.add("warn");
      status.textContent = "Ayarlar değişti: yeniden önizleyip onayla.";
    } else {
      status.textContent = "Henüz önizlenmedi. Önizle, doğruysa kaydet.";
    }
  }

  // ---- dosya secimi + yukleme cubugu
  const fi = el("input");
  fi.type = "file";
  fi.accept = ".3mf,.stl,model/3mf,model/stl";
  fi.hidden = true;
  const up = el("div", "pt-up");
  const bar = el("div", "pt-bar");
  const fill = el("i");
  bar.append(fill);
  const txt = el("div", "pt-up-txt");
  up.append(bar, txt);
  function paintUp() {
    const u = uploads.get(key);
    up.hidden = !u;
    if (!u) return;
    up.className = `pt-up${u.err ? " err" : ""}`;
    fill.style.width = `${u.pct}%`;
    txt.textContent = u.text;
  }
  fi.onchange = async () => {
    const f = fi.files?.[0];
    fi.value = "";
    if (!f) return;
    if (!/\.(3mf|stl)$/i.test(f.name)) return toast("Yalnızca .3mf ya da .stl dosyası", 4000);
    if (f.size > 90 * 1024 * 1024) return toast("Dosya en fazla 90 MB olabilir", 4000);
    if (uploads.get(key) && !uploads.get(key).err) return;
    const u = { pct: 0, text: `%0 · ${mb(f.size)} MB`, err: false };
    uploads.set(key, u);
    views.get(key)?.paint();
    try {
      const r = await uploadModel(f, (v) => {
        u.pct = Math.round(v * 100);
        u.text = u.pct >= 100 ? "Sunucu dosyayı işliyor, parçalar ayrılıyor…" : `%${u.pct} · ${mb(v * f.size)} / ${mb(f.size)} MB`;
        views.get(key)?.bar();
      }, p.model?.file || "");
      uploads.delete(key);
      const cur = draftOf(draft.id)?.products.find((x) => x.id === p.id);
      if (cur) {
        const old = new Map((cur.model?.parts || []).map((x) => [x.key, x])); // ayni parca: renk/ad korunur
        for (const x of r.parts) {
          const o = old.get(x.key);
          if (o) Object.assign(x, { name: o.name, color: o.color, paint: o.paint || null });
        }
        const same = cur.model?.file === r.file;
        cur.model = { ...r, up: same ? cur.model.up : "z", front: same ? cur.model.front || 0 : 0, front_note: same ? cur.model.front_note || "" : "" };
        cur._dirty = true;
      }
    } catch (e) {
      Object.assign(u, { err: true, text: `Yüklenemedi: ${e.message}` });
      toast(e.message, 5000);
    }
    views.get(key)?.paint();
  };

  function pickBtn(label) {
    const b = el("button", "btn sm pt-pick", label);
    b.type = "button";
    b.onclick = () => fi.click();
    return b;
  }

  // ---- parca resimleri (sunucu cizer; hazir olunca yerine konur)
  async function pollThumbs() {
    const m = p.model;
    if (!m) return;
    const { file, up: ax } = m;
    for (let i = 0; i < 200; i++) {
      let r;
      try {
        r = await api(`/api/parts/thumbs/${file}/${ax}`);
      } catch (e) {
        return;
      }
      if (!live() || p.model?.file !== file || p.model.up !== ax) return;
      if (r.status === "done") {
        for (const [k, im] of imgs) { im.src = `${API}/api/parts/thumb/${file}/${ax}/${k}.jpg`; im.classList.add("ok"); }
        return;
      }
      if (r.status === "error") return;
      await sleep(1500);
    }
  }

  function swatches(part, onPick) {
    const row = el("div", "pt-colors");
    for (const [name, hex] of palette) {
      const b = el("button", "pt-sw");
      b.type = "button";
      b.style.background = hex;
      b.title = name;
      b.dataset.hex = hex;
      b.setAttribute("aria-label", name);
      b.onclick = () => { part.color = hex; touch(); onPick(); };
      row.append(b);
    }
    if (part.hint) {
      const h = el("button", "chip pt-hint");
      h.type = "button";
      h.dataset.hex = part.hint;
      h.append(el("i"), document.createTextNode("Dosyadaki renk"));
      h.firstChild.style.background = part.hint;
      h.onclick = () => { part.color = part.hint; touch(); onPick(); };
      row.append(h);
    }
    const m = el("button", "chip pt-multi", "Çok renkli · boya");
    m.type = "button";
    m.onclick = () => paintPart(part, onPick);
    row.append(m);
    return row;
  }

  // 3B boyama penceresi: kaydedilince parca "boyali" (color: multi) olur
  function paintPart(part, onDone) {
    openPainter({
      file: p.model.file, up: p.model.up, part, palette,
      onDone: (paint) => { Object.assign(part, { color: "multi", paint }); touch(); onDone(); },
    });
  }

  function partRow(part) {
    const row = el("div", "pt-row");
    const im = el("img", "pt-img");
    im.alt = "";
    imgs.set(part.key, im);
    const main = el("div", "pt-main");
    const nm = el("input", "text-input pt-name");
    nm.value = part.name || "";
    nm.placeholder = "Parça adı";
    nm.autocomplete = "off";
    nm.oninput = () => { part.name = nm.value; touch(); };
    const dims = el("div", "pt-dims", `${part.count > 1 ? `${part.count} adet · ` : ""}${dimText(part.dims || [0, 0, 0])}`);
    const need = el("div", "pt-need", "Renk seçilmedi");
    const painted = el("div", "pt-painted");
    const edit = el("button", "btn sm ghost", "Boyamayı düzenle");
    edit.type = "button";
    edit.onclick = () => paintPart(part, sync);
    const sync = () => {
      row.querySelectorAll(".pt-sw, .pt-hint").forEach((x) => x.classList.toggle("on", x.dataset.hex === part.color));
      row.querySelector(".pt-multi").classList.toggle("on", part.color === "multi");
      need.hidden = Boolean(part.color);
      painted.hidden = part.color !== "multi";
      painted.textContent = "";
      if (part.color === "multi") {
        painted.append(el("span", "pt-painted-txt", `Boyandı · ${part.paint?.cols?.length || 0} renk`), edit);
      }
    };
    main.append(nm, dims, swatches(part, sync), need, painted);
    row.append(im, main);
    sync();
    return row;
  }

  function paintBody() {
    body.textContent = "";
    imgs.clear();
    const m = p.model;
    const u = uploads.get(key);
    if (!m) {
      body.append(el("div", "pt-help", "SolidWorks'te montajı 3MF olarak dışa aktar (Dosya → Farklı Kaydet → 3MF), buraya yükle; parçaları ayırıp her biri için renk soracağım. Birden fazla renkli parçayı 3B görünümde kendin boyarsın. Tek parça için STL de olur."));
      const acts = el("div", "pt-acts");
      acts.append(pickBtn(u && !u.err ? "Yükleniyor…" : "3MF / STL dosyası seç"));
      if (u && !u.err) acts.firstChild.disabled = true;
      body.append(acts, up);
      paintUp();
      paintStatus();
      return;
    }
    const head = el("div", "pt-mhead");
    head.append(el("div", "pt-mname", `${m.name} · ${m.parts.length} parça, ${m.parts.reduce((n, x) => n + x.count, 0)} adet`));
    const swap = pickBtn(u && !u.err ? "Yükleniyor…" : "Dosyayı değiştir");
    if (u && !u.err) swap.disabled = true;
    const del = el("button", "br-x pt-x", "✕");
    del.type = "button";
    del.title = "Modeli kaldır";
    del.onclick = async () => {
      if (!(await confirmBox({ title: "Model kaldırılsın mı?", text: "Seçtiğin renkler de silinir.", ok: "Kaldır" }))) return;
      p.model = null;
      touch();
      paintBody();
    };
    head.append(swap, del);
    body.append(head, up);
    const upRow = el("div", "pt-uprow");
    upRow.append(el("span", "pt-uplabel", "Modelin üstü:"));
    for (const [v, label] of [["z", "Z yukarı"], ["y", "Y yukarı"]]) {
      const c = el("button", `chip${m.up === v ? " on" : ""}`, label);
      c.type = "button";
      c.onclick = () => {
        if (m.up === v) return;
        m.up = v;
        m.front = 0; // ön yüz seçimi üst eksene bağlı: yeniden seçilsin
        touch();
        paintFront();
        upRow.querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c));
        for (const im of imgs.values()) { im.removeAttribute("src"); im.classList.remove("ok"); }
        pollThumbs();
      };
      upRow.append(c);
    }
    upRow.append(el("div", "pt-uphelp", "Önizlemede model yan yatık çıkarsa Y yukarı'yı dene."));
    body.append(upRow);
    const frontRow = el("div", "pt-frontrow");
    function paintFront() {
      frontRow.textContent = "";
      const pick = el("button", "btn sm", m.front ? "Ön yüzü değiştir" : "Ön yüzü seç");
      pick.type = "button";
      pick.onclick = () => pickFront(p, () => { touch(); paintFront(); });
      const note = el("input", "pt-frontnote");
      note.type = "text";
      note.maxLength = 200;
      note.placeholder = "Ön yüz nasıl tarif edilir? (ör. telefon numarasının göründüğü yüz)";
      note.value = m.front_note || "";
      note.oninput = () => { m.front_note = note.value; p._dirty = true; };
      frontRow.append(el("span", "pt-uplabel", "Ürünün ön yüzü:"), pick,
        el("span", "pt-frontstate", m.front ? `seçildi (${m.front * 90}° döndürüldü)` : "varsayılan"), note,
        el("div", "pt-uphelp", "AI videolarda ürün arkası dönük çıkıyorsa buradan gerçek ön yüzü işaretle; önizleme, görünümler ve dönen video ön yüzden başlar."));
    }
    paintFront();
    body.append(frontRow);
    const list = el("div", "pt-list");
    for (const part of m.parts) list.append(partRow(part));
    body.append(list);
    const acts = el("div", "pt-acts");
    const prev = el("button", "btn sm primary pt-prev", "Önizleme oluştur");
    prev.type = "button";
    prev.onclick = async () => {
      prev.disabled = true;
      try {
        await runPreview(draft, p);
      } finally {
        prev.disabled = false;
      }
    };
    acts.append(prev);
    body.append(acts);
    paintUp();
    paintStatus();
    pollThumbs();
  }

  sec.append(body, status, fi);
  paintBody();
  return sec;
}

function previewModal() {
  const scrim = el("div", "dlg-scrim");
  const box = el("div", "dlg pt-dlg");
  scrim.append(box);
  document.body.append(scrim);
  const close = () => { scrim.classList.add("out"); setTimeout(() => scrim.remove(), 140); };
  return { box, close };
}

// Modeli dört yönden gösterir; "ön yüz bu" denen yön m.front olur (sunucu modeli o yüz öne gelecek şekilde döndürür)
async function pickFront(p, done) {
  const m = p.model;
  if (!m) return;
  const { file, up } = m;
  const dlg = previewModal();
  let closed = false;
  const shut = dlg.close;
  dlg.close = () => { closed = true; shut(); };
  dlg.box.append(el("div", "dlg-title", "Ön yüzü seç"));
  const msg = el("div", "dlg-text", "Resimler hazırlanıyor…");
  const grid = el("div", "pt-fronts");
  const acts = el("div", "dlg-actions");
  const cancel = el("button", "btn ghost", "Vazgeç");
  cancel.type = "button";
  cancel.onclick = dlg.close;
  acts.append(cancel);
  dlg.box.append(msg, grid, acts);
  for (let i = 0; i < 200 && !closed; i++) {
    let r;
    try {
      r = await api(`/api/parts/fronts/${file}/${up}`);
    } catch (e) {
      msg.textContent = e.message;
      return;
    }
    if (r.status === "error") { msg.textContent = "Resimler çizilemedi, tekrar dene."; return; }
    if (r.status === "done") break;
    await sleep(1500);
  }
  if (closed) return;
  msg.textContent = "Ürünün müşteriye gösterilen ön yüzü hangisi? (Montajlanmış, kullanıma hazır hali.) Başka bir yüz görünüyorsa onu seç.";
  const cur = m.front || 0;
  for (let i = 0; i < 4; i++) {
    const b = el("button", `pt-front${i === cur ? " on" : ""}`);
    b.type = "button";
    const im = el("img");
    im.src = `${API}/api/parts/front/${file}/${up}/${i}.jpg`;
    im.alt = `Yön ${i + 1}`;
    b.append(im);
    b.onclick = () => {
      m.front = i; // resimler ham modelden çizilir: i. resim = i. yüz; sunucu o yüzü öne çevirir
      dlg.close();
      done();
    };
    grid.append(b);
  }
}

async function runPreview(draft, p) {
  const model = p.model;
  if (!model) return toast("Önce bir 3MF yükle");
  const none = model.parts.find((x) => !x.color);
  if (none) return toast(`"${none.name}" için renk seç ya da boya`, 4500);
  const bad = model.parts.find((x) => x.color === "multi" && !x.paint);
  if (bad) return toast(`"${bad.name}" için boyama yap`, 4500);
  const ok = await confirmBox({
    title: "Önizleme oluşturulsun mu?",
    text: "Model sunucuda çizilir; birkaç saniye ile bir dakika sürebilir.",
    ok: "Evet, oluştur",
  });
  if (!ok) return;
  const m = previewModal();
  let stop = false;
  const title = el("div", "dlg-title", "Önizleme hazırlanıyor");
  const msg = el("div", "dlg-text", "Başlıyor…");
  const bar = el("div", "pt-bar");
  const fill = el("i");
  bar.append(fill);
  const hide = el("button", "btn ghost", "Kapat");
  hide.type = "button";
  hide.onclick = () => { stop = true; m.close(); };
  const acts = el("div", "dlg-actions");
  acts.append(hide);
  m.box.append(title, msg, bar, acts);
  const fail = (text) => {
    title.textContent = "Önizleme yapılamadı";
    msg.textContent = text;
    bar.remove();
  };
  let job;
  try {
    job = (await api("/api/parts/preview", { method: "POST", body: {
      brand: draft.id, product: p.id,
      model: { file: model.file, up: model.up, front: model.front || 0, front_note: model.front_note || "", parts: model.parts.map(({ key, name, color, paint }) => ({ key, name, color, paint })) },
    } })).job;
  } catch (e) {
    return fail(e.message);
  }
  for (;;) {
    await new Promise((r) => setTimeout(r, 1000));
    if (stop) return;
    let j;
    try {
      j = await api(`/api/parts/job/${job}`);
    } catch (e) {
      return fail(e.message);
    }
    msg.textContent = j.message || "";
    fill.style.width = `${Math.round((j.progress || 0) * 100)}%`;
    if (j.status === "error") return fail(j.error || "Bilinmeyen hata");
    if (j.status === "done") {
      showPreview(m, draft, p, job, j.result);
      return;
    }
  }
}

function showPreview(m, draft, p, job, res) {
  m.box.textContent = "";
  const file = (n) => `${API}/api/parts/file/${job}/${n}`;
  m.box.append(el("div", "dlg-title", res.reused ? "Kayıtlı model" : "Önizleme"));
  const stage = el("div", "pt-stage");
  const show = (kind, name) => {
    stage.textContent = "";
    let node;
    if (kind === "video") {
      node = el("video");
      node.src = file(name);
      node.autoplay = true;
      node.loop = true;
      node.muted = true;
      node.playsInline = true;
      node.controls = true;
    } else {
      node = el("img");
      node.src = file(name);
      node.alt = "";
    }
    stage.append(node);
  };
  const thumbs = el("div", "pt-thumbs");
  const items = [["video", res.turn, "Dönen"], ...res.views.map((v) => ["img", v.name, v.label])];
  items.forEach(([kind, name, label], i) => {
    const b = el("button", `pt-th${i ? "" : " on"}`, label);
    b.type = "button";
    b.onclick = () => {
      thumbs.querySelectorAll(".pt-th").forEach((x) => x.classList.toggle("on", x === b));
      show(kind, name);
    };
    thumbs.append(b);
  });
  show("video", res.turn);
  m.box.append(stage, thumbs);
  const info = el("div", "pt-info");
  info.append(el("div", "", `Birleşik boyut: ${dimText(res.size)}`));
  for (const x of res.parts) info.append(el("div", "pt-part", `${x.name}${x.count > 1 ? ` ×${x.count}` : ""} · ${x.color}${x.paint?.length ? ` (${x.paint.join(", ")})` : ""} · ${dimText(x.dims)}`));
  m.box.append(info);
  m.box.append(el("div", "dlg-text", "Doğruysa kaydet: model bu haliyle saklanır, AI videolarda yeniden kurmaz. Yanlışsa \"Düzelt\" de, boyamayı ya da yönü değiştirip tekrar önizle."));
  const acts = el("div", "dlg-actions");
  const no = el("button", "btn ghost", "Düzelt");
  no.type = "button";
  no.onclick = m.close;
  const yes = el("button", "btn primary", "Doğru, kaydet");
  yes.type = "button";
  yes.onclick = async () => {
    yes.disabled = no.disabled = true;
    yes.textContent = "Kaydediliyor…";
    try {
      await saveBrand(draft.id);
      await api("/api/parts/approve", { method: "POST", body: { job } });
      await load();
      drafts[draft.id] = clone(byId(draft.id));
      keepOpen(renderEditor);
      renderQuick();
      toast("Model kaydedildi");
      m.close();
    } catch (e) {
      yes.disabled = no.disabled = false;
      yes.textContent = "Doğru, kaydet";
      toast(e.message, 5000);
    }
  };
  acts.append(no, yes);
  m.box.append(acts);
}

function renderEditor() {
  const box = $("#stBrandEdit");
  box.textContent = "";
  const id = curId();
  const draft = draftOf(id);
  if (!draft) {
    box.append(el("div", "muted", "Marka bilgisi yüklenemedi."));
    return;
  }
  box.append(el("div", "sub-head", `${draft.name || "Marka"} bilgileri`));
  const rerender = () => { renderEditor(); renderQuick(); };
  for (const [k, label] of FIELDS) {
    box.append(input(label, draft[k], (v) => { draft[k] = v; }, { area: k === "audience" || k === "tone", rows: 2 }));
  }
  const cols = el("div", "field");
  cols.append(el("div", "field-head", "Marka renkleri (koyu · vurgu · açık)"));
  const cr = el("div", "br-colors");
  for (let i = 0; i < 3; i++) {
    const c = el("input");
    c.type = "color";
    const set = (draft.colors || [])[i];
    c.value = set || DEFAULT_COLORS[i];
    c.classList.toggle("unset", !set);
    c.title = set ? set : "Seçilmedi";
    c.oninput = () => {
      draft.colors = draft.colors || [];
      for (let k = 0; k < i; k++) draft.colors[k] = draft.colors[k] || DEFAULT_COLORS[k]; // sira korunur
      draft.colors[i] = c.value.toUpperCase();
      cr.querySelectorAll("input").forEach((x, k) => x.classList.toggle("unset", !draft.colors[k]));
    };
    cr.append(c);
  }
  cols.append(cr);
  if (!(draft.colors || []).length) cols.append(el("div", "panel-note", "Renk seçilmedi: AI renkleri görsellere göre kendisi seçer."));
  box.append(cols);
  const lg = el("div", "field");
  lg.append(el("div", "field-head", "Logo (videolarda otomatik kullanılır)"));
  lg.append(imageStrip(draft.logo ? [draft.logo] : [], () => { draft.logo = ""; renderEditor(); },
    () => { pickFor = { kind: "logo" }; openMedia("image", "brand"); }, draft.logo ? "Değiştir" : "+ Logo"));
  box.append(lg);
  box.append(el("div", "sub-head", "Ürünler"));
  if (draft.site_synced) {
    box.append(el("div", "panel-note", "engrare.com'daki satıştaki ürünlerle otomatik eşlenir (satıştan kaldırılanlar gizlenir)."));
  }
  for (const p of draft.products) box.append(productCard(draft, p, rerender));
  if (draft.site_synced) {
    const syncBtn = el("button", "btn ghost sm", "Siteden yenile");
    syncBtn.type = "button";
    syncBtn.onclick = async () => {
      syncBtn.disabled = true;
      try {
        await refreshBrand(true);
        toast("Ürünler engrare.com ile eşitlendi");
      } catch (e) {
        toast(e.message, 4000);
      } finally {
        syncBtn.disabled = false;
      }
    };
    box.append(syncBtn);
  } else {
    const add = el("button", "btn ghost sm", "+ Ürün ekle");
    add.type = "button";
    add.onclick = () => {
      draft.products.push({ id: `u${Date.now().toString(36)}`, name: "", price: "", url: "", desc: "", features: [], images: [] });
      rerender();
      box.querySelectorAll(".br-prod").forEach((d, i, a) => { d.open = i === a.length - 1; });
    };
    box.append(add);
  }
  const save = el("button", "btn primary", "Marka bilgilerini kaydet");
  save.type = "button";
  save.onclick = async () => {
    save.disabled = true;
    try {
      await saveBrand(id);
      toast("Marka bilgileri kaydedildi");
    } catch (e) {
      toast(e.message, 4000);
    } finally {
      save.disabled = false;
    }
  };
  box.append(save);
}

// Acik urun kartlari yeniden cizimde kapanmasin
function keepOpen(fn) {
  const open = [...$("#stBrandEdit").querySelectorAll(".br-prod")].map((x) => x.open);
  fn();
  $("#stBrandEdit").querySelectorAll(".br-prod").forEach((x, i) => { x.open = Boolean(open[i]); });
}

async function saveBrand(id) {
  const r = await api(`/api/brand/${id}`, { method: "PUT", body: draftOf(id) });
  const handleChanged = (byId(id)?.handle || "") !== r.brand.handle;
  brands = brands.map((b) => (b.id === id ? r.brand : b));
  drafts[id] = clone(r.brand);
  if (curId() === id && !r.brand.products.some((p) => p.id === ctx.opts.product)) { ctx.opts.product = ""; ctx.save(); }
  renderSwitch();
  keepOpen(renderEditor);
  renderQuick();
  refreshIg(handleChanged);
  return r.brand;
}

// Olustur sayfasi: Marka panelinde secili markanin urunu; istek kutusunun altinda hizli fikirler (istegi doldurur)
function renderQuick() {
  const box = $("#stBrandQuick");
  const ideasBox = $("#stIdeas");
  const b = getBrand();
  box.hidden = !b;
  if (ideasBox) ideasBox.hidden = !b || !(ideas[b?.id] || []).length;
  if (!b) return;
  const body = $("#stBrandQuickBody");
  body.textContent = "";
  body.hidden = false;
  const f1 = el("div", "field");
  f1.append(el("div", "field-head", "Ürün"));
  const row = el("div", "chips");
  for (const [id, name] of [["", "Seçme"], ...b.products.map((p) => [p.id, p.name + (p.model3d?.state === "approved" ? " · 3B" : "")])]) {
    const c = el("button", `chip${(ctx.opts.product || "") === id ? " on" : ""}`, name);
    c.type = "button";
    c.onclick = () => {
      ctx.opts.product = id;
      ctx.save();
      row.querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c));
    };
    row.append(c);
  }
  f1.append(row);
  body.append(f1);
  if (!ideasBox) return;
  const r2 = el("div", "st-ideas-row");
  r2.append(el("span", "st-ideas-lab", "Fikir"));
  for (const i of ideas[b.id] || []) {
    const c = el("button", "chip sm", i.label);
    c.type = "button";
    c.onclick = () => {
      const p = b.products.find((x) => x.id === ctx.opts.product);
      const dur = $("#stDurations .chip.on")?.textContent.replace(/\D/g, "") || "15";
      const text = i.text.replaceAll("{urun}", p ? p.name : "Ürünümüz").replaceAll("{sn}", dur);
      ctx.setPrompt(text);
    };
    r2.append(c);
  }
  ideasBox.replaceChildren(r2);
}

function renderSwitch() {
  for (const box of document.querySelectorAll(".st-brand-switch")) box.replaceChildren(switchRow());
}

function switchRow() {
  const row = el("div", "chips");
  for (const b of brands) {
    const c = el("button", `chip${b.id === curId() ? " on" : ""}`, b.name);
    c.type = "button";
    c.onclick = () => {
      if (ctx.opts.brand === b.id) return;
      ctx.opts.brand = b.id;
      if (!b.products.some((p) => p.id === ctx.opts.product)) ctx.opts.product = "";
      ctx.save();
      renderSwitch();
      renderIg();
      renderEditor();
      renderQuick();
      ctx.onChange?.();
    };
    row.append(c);
  }
  return row;
}

// ---- Pinterest (video Pin): hesap + pano; Trial erisimde Sandbox ----
export function pnTarget(id = curId()) {
  const s = pn?.brands?.find((x) => x.id === id);
  const acc = s?.account || null;
  return {
    id, name: byId(id)?.name || s?.name || "", configured: Boolean(pn?.configured), account: acc,
    auto: s ? s.auto !== false : true, board: s?.board || "", boardName: s?.board_name || "", sandbox: Boolean(pn?.sandbox),
    linked: Boolean(acc && !acc.error && s?.board), loaded: Boolean(pn),
  };
}

export async function refreshPn() {
  try {
    pn = await api("/api/pinterest/status");
  } catch (e) {
    if (!pn) pn = { configured: false, brands: [] };
  }
  renderPn();
  ctx?.onChange?.();
  return pn;
}

async function pnSave(v) {
  try {
    pn = await api("/api/pinterest/config", { method: "POST", body: { client_id: v.id, client_secret: v.sec } });
    toast("Pinterest anahtarları kaydedildi");
  } catch (e) {
    toast(e.message, 5000);
  }
  renderPn();
}

export async function linkPinterest(id = curId()) {
  if (!pn?.configured) {
    openSocial("pn");
    toast("Önce Pinterest App ID ve App secret key'i gir");
    return;
  }
  const w = window.open("", "_blank");
  try {
    const { url: u } = await api("/api/pinterest/auth", { method: "POST", body: { brand: id } });
    pnPending = true;
    if (w) w.location.href = u;
    else location.href = u;
  } catch (e) {
    if (w) w.close();
    toast(e.message, 5000);
  }
}

window.addEventListener("message", (e) => {
  if (e.data?.type === "pinterest:linked") { pnPending = false; pnBoards = null; refreshPn(); }
});
window.addEventListener("focus", () => {
  if (pnPending) { pnPending = false; pnBoards = null; refreshPn(); }
});

async function loadBoards(t) {
  try {
    const r = await api(`/api/pinterest/boards?brand_id=${encodeURIComponent(t.id)}`);
    pnBoards = { brand: t.id, sandbox: r.sandbox, list: r.boards || [] };
  } catch (e) {
    pnBoards = { brand: t.id, sandbox: t.sandbox, list: [], error: e.message };
  }
  renderPn();
}

function renderPn() {
  const box = $("#stPnBody");
  if (!box) return;
  box.textContent = "";
  const t = pnTarget();
  const line = (cls, text) => box.append(el("div", `st-ig-line ${cls}`, text));
  if (!pn) {
    line("", "Yükleniyor…");
  } else if (!t.configured) {
    line("warn", "Pinterest bağlı değil. Önce developers.pinterest.com'daki uygulamanın App ID ve App secret key'ini gir, sonra hesabı bağla.");
  } else if (!t.account) {
    line("warn", `${t.name} için Pinterest hesabı bağlı değil.`);
  } else if (t.account.error) {
    line("warn", t.account.error);
  } else if (!t.board) {
    line("warn", `${t.account.username || "Pinterest"} bağlı; videoların gideceği panoyu aşağıdan seç.`);
  } else {
    line("ok", `✓ ${t.name} videoları ${t.account.username || "Pinterest"} hesabında “${t.boardName || t.board}” panosuna video Pin olarak yüklenir.`);
  }
  if (pn?.configured && t.sandbox) {
    line("warn", "Sandbox açık: Pin'ler yalnız sana görünür (Trial erişim). Standard erişim onaylanınca kapat.");
  }
  if (t.account && !t.account.error) {
    // pano secimi
    const head = el("div", "field-head", "Pano");
    box.append(head);
    const stale = !pnBoards || pnBoards.brand !== t.id || pnBoards.sandbox !== t.sandbox;
    if (stale || pnBoards.loading) {
      line("", "Panolar yükleniyor…");
      if (stale) {
        pnBoards = { brand: t.id, sandbox: t.sandbox, loading: true, list: [] };
        loadBoards(t);
      }
    } else {
      if (pnBoards.error) line("warn", pnBoards.error);
      const row = el("div", "chips");
      for (const bd of pnBoards.list) {
        const c = el("button", `chip${bd.id === t.board ? " on" : ""}`, bd.name || bd.id);
        c.type = "button";
        c.onclick = async () => {
          if (bd.id === t.board) return;
          try {
            pn = await api("/api/pinterest/brand", { method: "POST", body: { brand: t.id, board: bd.id, board_name: bd.name } });
            toast(`Pano: ${bd.name}`);
          } catch (e) {
            toast(e.message, 4000);
          }
          renderPn();
          ctx?.onChange?.();
        };
        row.append(c);
      }
      const add = el("button", "chip", "＋ Yeni pano");
      add.type = "button";
      add.onclick = () => {
        const f = el("div", "st-key-row");
        const inp = el("input", "text-input");
        inp.placeholder = "Pano adı (ör. Engrare 3D Videolar)";
        inp.value = `${t.name} Videolar`;
        f.append(inp);
        confirmBox({ title: "Yeni Pinterest panosu", ok: "Oluştur", content: f }).then(async (ok) => {
          if (!ok || !inp.value.trim()) return;
          try {
            pn = await api("/api/pinterest/boards", { method: "POST", body: { brand: t.id, name: inp.value.trim() } });
            pnBoards = null;
            toast("Pano oluşturuldu ve seçildi");
          } catch (e) {
            toast(e.message, 5000);
          }
          renderPn();
        });
        setTimeout(() => inp.focus(), 50);
      };
      row.append(add);
      box.append(row);
    }
    const lab = el("label", "st-yt-auto");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = t.auto;
    cb.onchange = async () => {
      try {
        pn = await api("/api/pinterest/brand", { method: "POST", body: { brand: t.id, auto: cb.checked } });
        toast(cb.checked ? "Instagram'a giden videolar Pinterest'e de yüklenecek" : "Otomatik Pinterest yüklemesi kapatıldı");
      } catch (e) {
        toast(e.message, 4000);
      }
      renderPn();
      ctx?.onChange?.();
    };
    lab.append(cb, document.createTextNode("Instagram'a giden her video (otomatik Reels dahil) aynı anda Pinterest'e video Pin olarak da yüklensin"));
    box.append(lab);
  }
  const acts = el("div", "st-ig-acts");
  const btn = (text, cls, fn) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    acts.append(b);
  };
  btn(t.account ? (t.account.error ? "Yeniden bağla" : "Hesabı değiştir") : "Pinterest'i bağla", "btn sm", () => linkPinterest(t.id));
  if (t.account) {
    btn("Bağlantıyı kaldır", "btn ghost sm", async () => {
      const ok = await confirmBox({ title: "Pinterest bağlantısı kaldırılsın mı?", text: `${t.name} videoları artık Pinterest'e yüklenmez.`, ok: "Kaldır", cancel: "Vazgeç", danger: true });
      if (!ok) return;
      try {
        pn = await api("/api/pinterest/brand", { method: "POST", body: { brand: t.id, unlink: true } });
      } catch (e) {
        toast(e.message, 4000);
      }
      renderPn();
      ctx?.onChange?.();
    });
  }
  box.append(acts);
  if (pn) {
    keyBox(box, {
      open: !pn.configured,
      fields: [
        { key: "id", label: "App ID", value: pn.client_id || "", ph: "15xxxxx (yalnız rakam)" },
        { key: "sec", label: "App secret key", secret: true, saved: pn.configured },
      ],
      notes: [["", "Pinterest uygulamasında Redirect URI olarak bunu ekle:"], ["mono", pn.redirect_uri || ""]],
      save: pnSave,
      extra: (d) => {
        const lab = el("label", "st-yt-auto");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = Boolean(pn.sandbox);
        cb.onchange = async () => {
          try {
            pn = await api("/api/pinterest/config", { method: "POST", body: { sandbox: cb.checked } });
            pnBoards = null;
            toast(cb.checked ? "Sandbox açık: panoyu yeniden seç" : "Canlı Pinterest: panoyu yeniden seç");
          } catch (e) {
            toast(e.message, 4000);
          }
          renderPn();
        };
        lab.append(cb, document.createTextNode("Sandbox (Trial erişim: Pin'ler yalnız sana görünür; Standard erişim onaylanınca kapat)"));
        d.append(lab);
      },
    });
  }
  renderSocialHub();
}

// ---- Threads: markanin hesabi (uzun omurlu token ya da OAuth); Instagram'a giden videolar ayni anda Threads'e ----
export function thTarget(id = curId()) {
  const s = th?.brands?.find((x) => x.id === id);
  const acc = s?.account || null;
  return {
    id, name: byId(id)?.name || s?.name || "", configured: Boolean(th?.configured), account: acc,
    auto: s ? s.auto !== false : true, linked: Boolean(acc && !acc.error), loaded: Boolean(th),
  };
}

export async function refreshTh() {
  try {
    th = await api("/api/threads/status");
  } catch (e) {
    if (!th) th = { configured: false, brands: [] };
  }
  renderTh();
  ctx?.onChange?.();
  return th;
}

async function thSaveToken(id, tok) {
  if (!tok) return toast("Token boş");
  try {
    th = await api("/api/threads/token", { method: "POST", body: { brand: id, token: tok } });
    const a = thTarget(id).account;
    toast(a ? `Threads bağlandı: @${a.username}` : "Token kaydedildi", 3500);
  } catch (e) {
    toast(e.message, 6000);
  }
  renderTh();
  ctx?.onChange?.();
}

async function thSaveApp(v) {
  try {
    th = await api("/api/threads/config", { method: "POST", body: { app_id: v.id, app_secret: v.sec } });
    toast("Threads uygulama anahtarları kaydedildi");
  } catch (e) {
    toast(e.message, 5000);
  }
  renderTh();
}

export async function linkThreads(id = curId()) {
  if (!th?.configured) {
    openSocial("th");
    toast("Token yapıştır ya da önce Threads App ID ve App Secret'ı gir");
    return;
  }
  const w = window.open("", "_blank");
  try {
    const { url: u } = await api("/api/threads/auth", { method: "POST", body: { brand: id } });
    thPending = true;
    if (w) w.location.href = u;
    else location.href = u;
  } catch (e) {
    if (w) w.close();
    toast(e.message, 5000);
  }
}

window.addEventListener("message", (e) => {
  if (e.data?.type === "threads:linked") { thPending = false; refreshTh(); }
});
window.addEventListener("focus", () => {
  if (thPending) { thPending = false; refreshTh(); }
});

function renderTh() {
  const box = $("#stThBody");
  if (!box) return;
  box.textContent = "";
  const t = thTarget();
  const line = (cls, text) => box.append(el("div", `st-ig-line ${cls}`, text));
  if (!th) {
    line("", "Yükleniyor…");
  } else if (!t.account) {
    line("warn", `${t.name} için Threads hesabı bağlı değil. Meta'daki User Token Generator'dan aldığın token'ı aşağıya yapıştır.`);
  } else if (t.account.error) {
    line("warn", t.account.error);
  } else {
    line("ok", `✓ ${t.name} videoları @${t.account.username} Threads hesabına yüklenir.`);
    if (t.account.expires_at) {
      const days = Math.round((t.account.expires_at * 1000 - Date.now()) / 86400000);
      line(days < 7 ? "warn" : "", `Token ${days} gün geçerli; sunucu haftada bir kendiliğinden yeniler.`);
    }
  }
  if (t.account) {
    const lab = el("label", "st-yt-auto");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = t.auto;
    cb.onchange = async () => {
      try {
        th = await api("/api/threads/brand", { method: "POST", body: { brand: t.id, auto: cb.checked } });
        toast(cb.checked ? "Instagram'a giden videolar Threads'e de yüklenecek" : "Otomatik Threads yüklemesi kapatıldı");
      } catch (e) {
        toast(e.message, 4000);
      }
      renderTh();
      ctx?.onChange?.();
    };
    lab.append(cb, document.createTextNode("Instagram'a giden her video (otomatik Reels dahil) aynı anda Threads'e de yüklensin"));
    box.append(lab);
  }
  const acts = el("div", "st-ig-acts");
  const btn = (text, cls, fn) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    acts.append(b);
  };
  if (th?.configured) btn(t.account ? (t.account.error ? "Yeniden bağla" : "Hesabı değiştir") : "Threads'i bağla", "btn sm", () => linkThreads(t.id));
  if (t.account) {
    btn("Bağlantıyı kaldır", "btn ghost sm", async () => {
      const ok = await confirmBox({ title: "Threads bağlantısı kaldırılsın mı?", text: `${t.name} videoları artık Threads'e yüklenmez; token sunucudan silinir.`, ok: "Kaldır", cancel: "Vazgeç", danger: true });
      if (!ok) return;
      try {
        th = await api("/api/threads/brand", { method: "POST", body: { brand: t.id, unlink: true } });
      } catch (e) {
        toast(e.message, 4000);
      }
      renderTh();
      ctx?.onChange?.();
    });
  }
  if (acts.childElementCount) box.append(acts);
  if (th) {
    keyBox(box, {
      open: !t.account,
      title: t.account ? "Token'ı değiştir" : "Token yapıştır",
      fields: [{ key: "tok", label: "Threads erişim token'ı (THAA…)", secret: true, area: true, saved: Boolean(t.account) }],
      notes: [["", "developers.facebook.com › uygulama › Use cases › Access the Threads API › Settings › User Token Generator › Generate Access Token. Hesap Threads Tester olarak eklenmiş ve profil herkese açık olmalı."]],
      save: (v) => thSaveToken(t.id, v.tok),
    });
    keyBox(box, {
      open: false,
      title: "Uygulama anahtarları (isteğe bağlı: “Threads'i bağla” düğmesi ve callback'ler için)",
      fields: [
        { key: "id", label: "Threads App ID", value: th.app_id || "", ph: "rakamlar" },
        { key: "sec", label: "Threads App Secret", secret: true, saved: th.configured },
      ],
      notes: [["", "Threads use case › Settings'teki adresler:"], ["mono", `Redirect: ${th.redirect_uri || ""}`],
        ["mono", `Uninstall: ${th.uninstall_uri || ""}`], ["mono", `Delete: ${th.delete_uri || ""}`]],
      save: thSaveApp,
    });
  }
  renderSocialHub();
}

// ---- X: markanin hesabi (OAuth 2.0 PKCE); Instagram'a giden videolar ayni anda X'e (adresler cikarilir) ----
export function xTarget(id = curId()) {
  const s = xs?.brands?.find((x) => x.id === id);
  const acc = s?.account || null;
  return {
    id, name: byId(id)?.name || s?.name || "", configured: Boolean(xs?.configured), account: acc,
    auto: s ? s.auto !== false : true, linked: Boolean(acc && !acc.error), loaded: Boolean(xs),
  };
}

export async function refreshX() {
  try {
    xs = await api("/api/x/status");
  } catch (e) {
    if (!xs) xs = { configured: false, brands: [] };
  }
  renderX();
  ctx?.onChange?.();
  return xs;
}

async function xSaveApp(v) {
  try {
    xs = await api("/api/x/config", { method: "POST", body: { client_id: v.id, client_secret: v.sec } });
    toast("X uygulama anahtarları kaydedildi");
  } catch (e) {
    toast(e.message, 5000);
  }
  renderX();
}

export async function linkX(id = curId()) {
  if (!xs?.configured) {
    openSocial("x");
    toast("Önce X OAuth 2.0 Client ID ve Client Secret'ı gir");
    return;
  }
  const w = window.open("", "_blank");
  try {
    const { url: u } = await api("/api/x/auth", { method: "POST", body: { brand: id } });
    xPending = true;
    if (w) w.location.href = u;
    else location.href = u;
  } catch (e) {
    if (w) w.close();
    toast(e.message, 5000);
  }
}

window.addEventListener("message", (e) => {
  if (e.data?.type === "x:linked") { xPending = false; refreshX(); }
});
window.addEventListener("focus", () => {
  if (xPending) { xPending = false; refreshX(); }
});

function renderX() {
  const box = $("#stXBody");
  if (!box) return;
  box.textContent = "";
  const t = xTarget();
  const line = (cls, text) => box.append(el("div", `st-ig-line ${cls}`, text));
  if (!xs) {
    line("", "Yükleniyor…");
  } else if (!xs.configured) {
    line("warn", "X uygulama anahtarları girilmemiş (console.x.com › uygulama › Keys and tokens › OAuth 2.0 Client ID ve Secret).");
  } else if (!t.account) {
    line("warn", `${t.name} için X hesabı bağlı değil. “X'i bağla”ya basıp markanın X hesabıyla izin ver.`);
  } else if (t.account.error) {
    line("warn", t.account.error);
  } else {
    line("ok", `✓ ${t.name} videoları @${t.account.username} X hesabına yüklenir.`);
    line("", "Metindeki adresler ve @adlar çıkarılır (bağlantılı gönderi ~13 kat pahalı); site X profilinde durur. Token sunucuda kendiliğinden yenilenir.");
  }
  if (t.account) {
    const lab = el("label", "st-yt-auto");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = t.auto;
    cb.onchange = async () => {
      try {
        xs = await api("/api/x/brand", { method: "POST", body: { brand: t.id, auto: cb.checked } });
        toast(cb.checked ? "Instagram'a giden videolar X'e de yüklenecek" : "Otomatik X yüklemesi kapatıldı");
      } catch (e) {
        toast(e.message, 4000);
      }
      renderX();
      ctx?.onChange?.();
    };
    lab.append(cb, document.createTextNode("Instagram'a giden her video (otomatik Reels dahil) aynı anda X'e de yüklensin"));
    box.append(lab);
  }
  const acts = el("div", "st-ig-acts");
  const btn = (text, cls, fn) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    acts.append(b);
  };
  if (xs?.configured) btn(t.account ? (t.account.error ? "Yeniden bağla" : "Hesabı değiştir") : "X'i bağla", "btn sm", () => linkX(t.id));
  if (t.account) {
    btn("Bağlantıyı kaldır", "btn ghost sm", async () => {
      const ok = await confirmBox({ title: "X bağlantısı kaldırılsın mı?", text: `${t.name} videoları artık X'e yüklenmez; token sunucudan silinir ve X'te iptal edilir.`, ok: "Kaldır", cancel: "Vazgeç", danger: true });
      if (!ok) return;
      try {
        xs = await api("/api/x/brand", { method: "POST", body: { brand: t.id, unlink: true } });
      } catch (e) {
        toast(e.message, 4000);
      }
      renderX();
      ctx?.onChange?.();
    });
  }
  if (acts.childElementCount) box.append(acts);
  if (xs) {
    keyBox(box, {
      open: !xs.configured,
      title: xs.configured ? "Uygulama anahtarlarını değiştir" : "Uygulama anahtarları",
      fields: [
        { key: "id", label: "OAuth 2.0 Client ID", value: xs.client_id || "", ph: "≈34 karakter" },
        { key: "sec", label: "OAuth 2.0 Client Secret", secret: true, saved: xs.configured },
      ],
      notes: [["", "console.x.com › uygulama › User authentication settings: Web app, automated app or bot; Callback URI:"],
        ["mono", xs.redirect_uri || ""]],
      save: xSaveApp,
    });
  }
  renderSocialHub();
}

// ---- ek mecralar (Bluesky, Telegram, LinkedIn): alan tanimlari sunucudan gelir, kutular ortak kurulur ----
export const MC_KEYS = ["bs", "tg", "li", "tm", "ms", "dc", "dm", "vm", "gb"];
const mcPlat = (k) => mc?.platforms?.find((p) => p.key === k) || null;

export function mcTarget(k, id = curId()) {
  const p = mcPlat(k);
  const s = p?.brands?.find((x) => x.id === id);
  const acc = s?.account || null;
  return {
    key: k, id, name: byId(id)?.name || s?.name || "", plat: p, account: acc, entry: s || null,
    auto: s ? s.auto !== false : true, linked: Boolean(acc && !acc.error), loaded: Boolean(mc),
    label: p?.name || k, dat: p?.dat || p?.name || k, loc: p?.loc || p?.name || k,
  };
}

export async function refreshMecra() {
  try {
    mc = await api("/api/mecra/status");
  } catch (e) {
    if (!mc) mc = { platforms: [] };
  }
  for (const k of MC_KEYS) renderMc(k);
  ctx?.onChange?.();
  return mc;
}

async function mcPost(path, body, okMsg) {
  try {
    mc = await api(`/api/mecra/${path}`, { method: "POST", body });
    if (okMsg) toast(typeof okMsg === "function" ? okMsg() : okMsg, 3500);
  } catch (e) {
    toast(e.message, 7000);
  }
  for (const k of MC_KEYS) renderMc(k);
  ctx?.onChange?.();
}

async function linkMc(k, id) {
  const w = window.open("", "_blank");
  try {
    const { url: u } = await api(`/api/mecra/${k}/auth`, { method: "POST", body: { brand: id } });
    mcPending = true;
    if (w) w.location.href = u;
    else location.href = u;
  } catch (e) {
    if (w) w.close();
    toast(e.message, 5000);
  }
}

window.addEventListener("message", (e) => {
  if (e.data?.type === "mecra:linked") { mcPending = false; refreshMecra(); }
});
window.addEventListener("focus", () => {
  if (mcPending) { mcPending = false; refreshMecra(); }
});

function renderMc(k) {
  const box = $(`#stMc_${k}`);
  if (!box) return;
  box.textContent = "";
  const t = mcTarget(k);
  const p = t.plat;
  const line = (cls, text) => box.append(el("div", `st-ig-line ${cls}`, text));
  if (!mc) {
    line("", "Yükleniyor…");
    return;
  }
  if (!p) {
    line("warn", "Bu mecra sunucuda tanımlı değil.");
    return;
  }
  const e = t.entry || {};
  if (p.oauth && !p.app_saved) line("warn", `${p.name} uygulama anahtarları girilmemiş.`);
  else if (!t.account && e.pending) line("warn", e.pending);
  else if (!t.account) line("warn", `${t.name} için ${p.name} hesabı bağlı değil.`);
  else if (t.account.error) line("warn", t.account.error);
  else {
    line("ok", `✓ ${t.name} videoları ${t.account.name || t.account.username} (${p.name}) hesabına yüklenir.`);
    if (t.account.warn) line("warn", t.account.warn);
    if (p.oauth && e.expires_at) {
      const days = Math.round((e.expires_at * 1000 - Date.now()) / 86400000);
      line(days < 10 ? "warn" : "", `İzin ${days} gün geçerli; süresi dolmadan “Yeniden bağla”ya bas.`);
    }
  }
  if (t.account) {
    const lab = el("label", "st-yt-auto");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = t.auto;
    cb.onchange = () => mcPost(`${k}/brand`, { brand: t.id, auto: cb.checked },
      cb.checked ? `Instagram'a giden videolar ${t.dat} de yüklenecek` : `Otomatik ${p.name} yüklemesi kapatıldı`);
    lab.append(cb, document.createTextNode(`Instagram'a giden her video (otomatik Reels dahil) aynı anda ${t.dat} de yüklensin`));
    box.append(lab);
  }
  const acts = el("div", "st-ig-acts");
  const btn = (text, cls, fn) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    acts.append(b);
  };
  if (p.oauth && p.app_saved) btn(t.account || e.authorized ? "Yeniden bağla" : `${p.name}'ı bağla`.replace("LinkedIn'ı", "LinkedIn'i"), "btn sm", () => linkMc(k, t.id));
  if (t.account || e.authorized) {
    btn("Bağlantıyı kaldır", "btn ghost sm", async () => {
      const ok = await confirmBox({ title: `${p.name} bağlantısı kaldırılsın mı?`, text: `${t.name} videoları artık ${t.dat} yüklenmez; giriş bilgileri sunucudan silinir.`, ok: "Kaldır", cancel: "Vazgeç", danger: true });
      if (ok) mcPost(`${k}/brand`, { brand: t.id, unlink: true });
    });
  }
  if (acts.childElementCount) box.append(acts);
  for (const n of p.notes || []) line("", n);
  if (p.fields?.length && (!p.oauth || e.authorized)) {
    keyBox(box, {
      open: !t.account,
      title: t.account ? "Bağlantı bilgilerini değiştir" : (p.oauth ? "Sayfa seçimi" : "Bağlantı bilgileri"),
      fields: p.fields.map((f) => ({ key: f.key, label: f.label, ph: f.ph || "", secret: Boolean(f.secret),
        saved: Boolean(e.saved?.[f.key]), value: f.secret ? "" : (e.values?.[f.key] || "") })),
      save: (v) => mcPost(`${k}/connect`, { brand: t.id, values: v }, () => {
        const a = mcTarget(k, t.id).account;
        return a ? `${p.name} bağlandı: ${a.name || a.username}` : "Kaydedildi";
      }),
    });
  }
  if (p.oauth) {
    keyBox(box, {
      open: !p.app_saved,
      title: p.app_saved ? "Uygulama anahtarlarını değiştir" : "Uygulama anahtarları",
      fields: p.app_fields.map((f) => ({ key: f.key, label: f.label, ph: f.ph || "", secret: Boolean(f.secret),
        saved: p.app_saved, value: f.secret ? "" : (p.app_values?.[f.key] || "") })),
      notes: [["", "Callback / redirect adresi:"], ["mono", p.redirect_uri || ""]],
      save: (v) => mcPost(`${k}/app`, { values: v }, `${p.name} uygulama anahtarları kaydedildi`),
    });
  }
  renderSocialHub();
}

// ---- anahtar formu: hesap pencerelerinde prompt() yerine yerinde duzenleme ----
// fields: [{ key, label, value, ph, secret, saved, area }]; gizli alanlar sunucudan geri gelmez: bos birakilirsa
// kayitli deger korunur (saved = kayitli bir deger var)
function keyBox(box, { open = false, title = "Anahtarları düzenle", fields, notes = [], save, extra = null }) {
  const d = el("details", "st-keys");
  d.open = open;
  d.append(el("summary", "", title));
  const inputs = {};
  for (const f of fields) {
    const lab = el("label", "st-key-field");
    lab.append(el("span", "field-head", f.label));
    const wrap = el("div", "st-key-row");
    const inp = el(f.area ? "textarea" : "input", "text-input");
    if (f.area) inp.rows = 3;
    else inp.type = f.secret ? "password" : "text";
    if (f.area && f.secret) inp.classList.add("st-key-mask");
    inp.value = f.value || "";
    inp.placeholder = f.secret && f.saved ? "Kayıtlı · değiştirmek için yeni değeri yapıştır" : (f.ph || "");
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.setAttribute("autocapitalize", "off");
    wrap.append(inp);
    if (f.secret) { // goster / gizle
      const eye = el("button", "btn ghost sm st-key-eye", "Göster");
      eye.type = "button";
      eye.onclick = () => {
        const hide = f.area ? !inp.classList.toggle("st-key-mask") : inp.type === "password";
        if (!f.area) inp.type = hide ? "text" : "password";
        eye.textContent = (f.area ? !inp.classList.contains("st-key-mask") : inp.type === "text") ? "Gizle" : "Göster";
      };
      wrap.append(eye);
    }
    inputs[f.key] = inp;
    lab.append(wrap);
    d.append(lab);
  }
  for (const [cls, text] of notes) d.append(el("div", `st-ig-line ${cls}`, text));
  const acts = el("div", "st-ig-acts");
  const b = el("button", "btn primary sm", "Kaydet");
  b.type = "button";
  b.onclick = async () => {
    b.disabled = true;
    try {
      await save(Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.value.trim()])));
    } finally {
      b.disabled = false;
    }
  };
  acts.append(b);
  d.append(acts);
  if (extra) extra(d);
  box.append(d);
  return d;
}

// ---- Otomasyon > Sosyal hesaplar: logolu kutular; dokununca mecranin penceresi (baglanti + anahtarlar) ----
const SOC = [
  ["ig", "Instagram", "#E4405F", "stIgBody"],
  ["fb", "Facebook", "#0866FF", "stFbBody"],
  ["tt", "TikTok", "#000000", "stTtBody"],
  ["yt", "YouTube", "#FF0000", "stYtBody"],
  ["pn", "Pinterest", "#BD081C", "stPnBody"],
  ["th", "Threads", "#000000", "stThBody"],
  ["x", "X", "#000000", "stXBody"],
  ["li", "LinkedIn", "#0A66C2", "stMc_li"],
  ["bs", "Bluesky", "#1185FE", "stMc_bs"],
  ["tg", "Telegram", "#26A5E4", "stMc_tg"],
  ["tm", "Tumblr", "#36465D", "stMc_tm"],
  ["ms", "Mastodon", "#6364FF", "stMc_ms"],
  ["dc", "Discord", "#5865F2", "stMc_dc"],
  ["dm", "Dailymotion", "#0066DC", "stMc_dm"],
  ["vm", "Vimeo", "#1AB7EA", "stMc_vm"],
  ["gb", "Google İşletme", "#4285F4", "stMc_gb"],
];
let socOpen = null; // { k, close }
const DARK = new Set(["tt", "th", "x"]); // siyah logolu mecralar: koyu zemin, beyaz logo

function socLogo(k, color, size = 26) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", SOC_PATH[k]);
  path.setAttribute("fill", color);
  svg.append(path);
  return svg;
}

function socState(k) {
  const off = (text) => ({ cls: "off", text });
  const warn = (text) => ({ cls: "warn", text });
  const ok = (text, auto = true) => ({ cls: auto ? "ok" : "paused", text: auto ? text : `${text} · otomatik kapalı` });
  if (k === "ig") {
    if (!ig) return off("…");
    if (!ig.connected) return off("Bağlı değil");
    const t = igTarget();
    if (!t.handle) return warn("Instagram adı yok");
    if (!t.linked) return warn("Hesap eşleşmedi");
    const n = expiryNote(t.expires);
    return n?.warn ? warn(`@${t.username} · token bitiyor`) : ok(`@${t.username}`);
  }
  if (k === "fb") {
    if (!fb) return off("…");
    const t = fbTarget();
    if (!t.connected || t.igOnly) return off("Bağlı değil");
    if (!t.page) return warn("Sayfa yok");
    if (t.error) return warn("İzin eksik");
    return ok(t.page.name, t.auto);
  }
  if (k === "tt") {
    if (!tt) return off("…");
    const t = ttTarget();
    if (!t.configured) return off("Anahtar yok");
    if (!t.account) return off("Bağlı değil");
    if (t.account.error) return warn("Yeniden bağla");
    const who = t.account.username ? `@${t.account.username}` : (t.account.display_name || "Bağlı");
    return ok(`${who}${t.mode === "direct" ? "" : " · taslak"}`, t.auto);
  }
  if (k === "yt") {
    if (!yt) return off("…");
    const t = ytTarget();
    if (!t.configured) return off("Anahtar yok");
    if (!t.channel) return off("Bağlı değil");
    if (t.channel.error) return warn("Yeniden bağla");
    return ok(t.channel.handle || t.channel.title || "Bağlı", t.auto);
  }
  if (k === "pn") {
    if (!pn) return off("…");
    const t = pnTarget();
    if (!t.configured) return off("Anahtar yok");
    if (!t.account) return off("Bağlı değil");
    if (t.account.error) return warn("Yeniden bağla");
    if (!t.board) return warn("Pano seç");
    return ok(`${t.boardName || t.account.username}${t.sandbox ? " · Sandbox" : ""}`, t.auto);
  }
  if (k === "th") {
    if (!th) return off("…");
    const t = thTarget();
    if (!t.account) return off("Bağlı değil");
    if (t.account.error) return warn("Yeniden bağla");
    return ok(`@${t.account.username}`, t.auto);
  }
  if (MC_KEYS.includes(k)) {
    if (!mc) return off("…");
    const t = mcTarget(k);
    const e = t.entry || {};
    if (t.plat?.oauth && !t.plat.app_saved) return off("Anahtar yok");
    if (!t.account) return e.pending ? warn("Sayfa seç") : off("Bağlı değil");
    if (t.account.error) return warn("Yeniden bağla");
    return ok(t.account.name || t.account.username || "Bağlı", t.auto);
  }
  if (k === "x") {
    if (!xs) return off("…");
    const t = xTarget();
    if (!xs.configured) return off("Anahtar yok");
    if (!t.account) return off("Bağlı değil");
    if (t.account.error) return warn("Yeniden bağla");
    return ok(`@${t.account.username}`, t.auto);
  }
  return off("");
}

function renderSocialHub() {
  const grid = $("#stSocGrid");
  if (!grid) return;
  const b = getBrand();
  const who = $("#stSocBrand");
  if (who) who.textContent = b ? b.name : "";
  grid.replaceChildren(...SOC.map(([k, name, color]) => {
    const s = socState(k);
    const tile = el("button", `soc-tile ${s.cls}`);
    tile.type = "button";
    tile.title = `${name}: bağlantı ve anahtarlar`;
    const ic = el("span", "soc-ic");
    ic.style.setProperty("--soc", color);
    ic.append(socLogo(k, DARK.has(k) ? "#fff" : color));
    if (DARK.has(k)) ic.classList.add("dark");
    const txt = el("span", "soc-txt");
    txt.append(el("b", "", name), el("small", "", s.text));
    tile.append(ic, txt, el("i", "soc-dot"));
    tile.onclick = () => openSocial(k);
    return tile;
  }));
}

export function openSocial(k) {
  const def = SOC.find((x) => x[0] === k);
  if (!def) return;
  if (socOpen) socOpen.close();
  const [, name, color, bodyId] = def;
  const body = document.getElementById(bodyId);
  const hold = $("#stSocHold");
  if (!body || !hold) return;
  const prev = document.activeElement;
  const scrim = el("div", "dlg-scrim");
  const box = el("div", "dlg soc-dlg");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  const head = el("div", "soc-head");
  const ic = el("span", `soc-ic${DARK.has(k) ? " dark" : ""}`);
  ic.style.setProperty("--soc", color);
  ic.append(socLogo(k, DARK.has(k) ? "#fff" : color, 22));
  const ttl = el("div", "soc-ttl");
  ttl.append(el("div", "dlg-title", name), el("small", "muted", "Hesap bağlantısı ve anahtarlar"));
  const x = el("button", "sheet-close", "✕");
  x.type = "button";
  x.setAttribute("aria-label", "Kapat");
  head.append(ic, ttl, x);
  box.append(head);
  if (brands.length > 1) {
    const sw = el("div", "st-brand-switch soc-brand");
    sw.append(switchRow());
    box.append(sw);
  }
  body.hidden = false;
  box.append(body);
  scrim.append(box);
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    hold.append(body);
    scrim.classList.add("out");
    setTimeout(() => scrim.remove(), 140);
    socOpen = null;
    prev?.focus?.();
  };
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  };
  x.onclick = close;
  let downOnScrim = false;
  scrim.addEventListener("pointerdown", (e) => { downOnScrim = e.target === scrim; });
  scrim.addEventListener("click", (e) => { if (downOnScrim && e.target === scrim) close(); downOnScrim = false; });
  document.addEventListener("keydown", onKey, true);
  document.body.append(scrim);
  socOpen = { k, close };
  ({ ig: () => refreshIg(), fb: () => refreshFb(), tt: refreshTt, yt: refreshYt, pn: refreshPn, th: refreshTh, x: refreshX, bs: refreshMecra, tg: refreshMecra, li: refreshMecra, tm: refreshMecra, ms: refreshMecra, dc: refreshMecra, dm: refreshMecra, vm: refreshMecra, gb: refreshMecra })[k]?.();
  x.focus();
}

// ---- Instagram baglantisi ----
function fmtLeft(ts) {
  const h = Math.round((ts * 1000 - Date.now()) / 3600000);
  if (h < 1) return "1 saatten kısa";
  return h < 48 ? `${h} saat` : `${Math.round(h / 24)} gün`;
}

// 0 = suresiz, null = bilinmiyor / kendiliginden yenilenir
function expiryNote(exp) {
  if (!exp) return null;
  if (exp * 1000 < Date.now()) return { warn: true, text: "Token'ın süresi doldu; yükleme yapılamaz. Yeni token yapıştır." };
  if (exp * 1000 - Date.now() > 7 * 86400000) return { warn: false, text: `Token ${fmtLeft(exp)} geçerli.` };
  return {
    warn: true,
    text: `Token ${fmtLeft(exp)} sonra bitiyor. Meta'nın Access Token Debugger sayfasında "Extend Access Token" ile uzun süreli token alıp yapıştır; sayfa token'ları süresiz olur.`,
  };
}

async function igSave(tok) {
  try {
    ig = await api("/api/instagram/connect", { method: "POST", body: { token: tok } });
    toast(`Bağlandı: ${(ig.accounts || []).map((a) => `@${a.username}`).join(", ")}`, 3500);
  } catch (e) {
    toast(e.message, 5000);
  }
  renderIg();
  renderExportBox();
  refreshFb(true);
  ctx?.onChange?.();
  return Boolean(ig?.connected);
}

// Disa aktar penceresi / Olustur sayfasi "hesap ayarlari": Instagram penceresi acilir
export function linkInstagram() {
  openSocial("ig");
}

function renderIg() {
  const box = $("#stIgBody");
  if (!box) return;
  box.textContent = "";
  const t = igTarget();
  const line = (cls, text) => box.append(el("div", `st-ig-line ${cls}`, text));
  if (!ig) {
    line("", "Yükleniyor…");
  } else if (!ig.connected) {
    line("warn", "Instagram bağlı değil. Facebook hesabının erişim token'ını bağla; iki marka da aynı bağlantıyı kullanır.");
  } else {
    if (ig.accounts?.length) line("", `Bağlı hesaplar: ${ig.accounts.map((a) => `@${a.username}`).join(", ")}`);
    if (!t.handle) {
      line("warn", `${t.name} için Instagram adı yazılı değil; aşağıdaki "Instagram" alanına yaz.`);
    } else if (t.linked) {
      line("ok", `✓ ${t.name} videoları @${t.username} hesabına yüklenir.`);
      const n = expiryNote(t.expires);
      if (n) line(n.warn ? "warn" : "", n.text);
    } else {
      line("warn", `${t.name} (${t.handle}) bu bağlantıda henüz yok. Hesabı Facebook sayfasına bağlayıp token'ı o sayfayı da seçerek yenile; bağlanınca otomatik kullanılır.`);
    }
    if (ig.error) line("warn", ig.error);
  }
  const acts = el("div", "st-ig-acts");
  if (ig?.connected) {
    const scan = el("button", "btn ghost sm", "Hesapları yeniden tara");
    scan.type = "button";
    scan.onclick = async () => {
      scan.disabled = true;
      await refreshIg(true);
      toast(igTarget().linked ? `${igTarget().name} hesabı hazır` : "Tarandı");
    };
    acts.append(scan);
    const off = el("button", "btn ghost sm", "Bağlantıyı kes");
    off.type = "button";
    off.onclick = async () => {
      const ok = await confirmBox({ title: "Instagram bağlantısı kesilsin mi?", text: "Videolar Instagram'a (ve aynı token'la Facebook'a) yüklenmez.", ok: "Kes", cancel: "Vazgeç", danger: true });
      if (!ok) return;
      try {
        ig = await api("/api/instagram/disconnect", { method: "POST" });
      } catch (e) {
        toast(e.message, 4000);
      }
      renderIg();
      renderExportBox();
      refreshFb(true);
      ctx?.onChange?.();
    };
    acts.append(off);
  }
  if (acts.childElementCount) box.append(acts);
  if (ig) {
    keyBox(box, {
      open: !ig.connected,
      title: ig.connected ? "Token'ı değiştir" : "Token gir",
      fields: [{ key: "tok", label: "Facebook / Instagram erişim token'ı (EAA… ya da IGAA…)", secret: true, area: true, saved: ig.connected }],
      notes: [["", "Meta Graph API Explorer'da instagram_basic, instagram_content_publish, pages_show_list, pages_read_engagement, pages_manage_posts izinleriyle token al; Access Token Debugger'da 'Extend' ile uzun süreli yap."]],
      save: (v) => (v.tok ? igSave(v.tok) : toast("Token boş")),
    });
  }
  renderFb();
  renderTt();
  renderYt();
  renderPn();
  renderTh();
  renderX();
  for (const k of MC_KEYS) renderMc(k);
  renderSocialHub();
}

// ---- Disa aktar penceresindeki Instagram kutusu (ui.js) ----
export const exportTarget = () => igTarget(byId(exportPick) ? exportPick : curId());

export function renderExportBox() {
  const box = $("#igBrands");
  if (!box || !brands.length) return;
  const t = exportTarget();
  box.textContent = "";
  for (const b of brands) {
    const c = el("button", `chip${b.id === t.id ? " on" : ""}`, b.name);
    c.type = "button";
    c.onclick = () => { exportPick = b.id; renderExportBox(); };
    box.append(c);
  }
  $("#igWho").textContent = !t.connected ? "Hesap bağlı değil"
    : t.linked ? `@${t.username} ve bağlı tüm mecralara gönderilir` : `${t.name} hesabı henüz bağlı değil`;
}

// Drive medya cekmecesinden gelen gorsel
window.addEventListener("brand:pick", (e) => {
  const d = e.detail;
  const draft = draftOf(curId());
  if (!d?.path || d.type !== "image" || !pickFor || !draft) return;
  if (pickFor.kind === "logo") {
    draft.logo = d.path;
    toast("Logo seçildi (kaydetmeyi unutma)");
  } else {
    const p = pickFor.product;
    p.images = p.images || [];
    if (p.images.includes(d.path)) return toast("Bu görsel zaten ekli");
    if (p.images.length >= 8) return toast("En fazla 8 görsel");
    p.images.push(d.path);
    toast(`Eklendi: ${d.name}`);
  }
  const open = [...$("#stBrandEdit").querySelectorAll(".br-prod")].map((x) => x.open);
  renderEditor();
  $("#stBrandEdit").querySelectorAll(".br-prod").forEach((x, i) => { x.open = Boolean(open[i]); });
});

// Ayarlar disaridan degisince (ör. "yeniden olustur") marka dugmeleri tazelenir
export function syncBrand() {
  if (!ctx || !brands.length) return;
  normalize();
  renderSwitch();
  renderIg();
  renderEditor();
  renderQuick();
}

export async function initBrand(c) {
  ctx = c;
  await load();
  normalize();
  renderSwitch();
  renderIg();
  renderEditor();
  renderQuick();
  refreshIg();
}
