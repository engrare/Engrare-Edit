// AI Studyo > Olustur > "Sistemi duzenle": edit.engrare.com'un kodunu sohbetle degistirme.
// Mesaj secili AI'ye gider; kopyada calisir, deneme gecerse sunucu yayina alir. Bu dosya yalniz sohbeti gosterir.
import { $, api, el, icon, toast } from "./api.js";
import { confirmBox } from "./dialog.js";

const AKTIF = ["calisiyor", "kontrol", "uygulaniyor"];
const ORNEKLER = [
  "Geçmiş sayfasına arama kutusu ekle",
  "Stüdyo'daki yazıları biraz büyüt",
  "Otomatik Reels tam olarak nasıl çalışıyor?",
];
let ai = null;      // studio.js'ten: { label(), provider(), tier(), levels(), setProvider(), setTier() }
let d = { mesajlar: [], calisiyor: false, bekleyen: false, yedek: { liste: [] } };
let acik = false;
let zaman = 0;
let gonderiliyor = false;
let cizilen = "";
let eskiTaslak = false; // kutudaki yazi onceki sayfadan geri geldi

// Gonderilmemis yazi her tusta tarayicida saklanir: telefon arka plandaki sekmeyi kapatip sayfayi yeniden yukleyebilir
const TASLAK = "engrare:sistemTaslak";
function taslak(metin) {
  try {
    if (metin) localStorage.setItem(TASLAK, metin);
    else localStorage.removeItem(TASLAK);
  } catch { /* depolama kapali: yazi yalniz ekranda kalir */ }
}
function taslakOku() {
  try { return localStorage.getItem(TASLAK) || ""; } catch { return ""; }
}
function kutuyaYaz(metin) {
  $("#ssText").value = metin;
  taslak(metin);
  boy();
  dugme();
}

const saat = (t) => new Date(t * 1000).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

// Kucuk markdown: **kalin**, `kod`, "- " liste (innerHTML yok: AI metni duz metin olarak eklenir)
function satirIci(host, metin) {
  for (const p of metin.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
    if (p.startsWith("**") && p.length > 4) host.append(el("b", null, p.slice(2, -2)));
    else if (p.startsWith("`") && p.length > 2) host.append(el("code", null, p.slice(1, -1)));
    else if (p) host.append(document.createTextNode(p));
  }
  return host;
}
function govde(metin) {
  const box = el("div", "ss-metin");
  let ul = null;
  for (const s of metin.split("\n")) {
    const m = s.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (m) {
      if (!ul) box.append(ul = el("ul"));
      ul.append(satirIci(el("li"), m[1]));
    } else {
      ul = null;
      if (s.trim()) box.append(satirIci(el("p"), s.replace(/^#+\s*/, "")));
    }
  }
  return box;
}

function durumSatiri(m) {
  const s = m.sonuc || {};
  const n = (m.dosyalar || []).length;
  if (AKTIF.includes(m.durum)) {
    const r = el("div", "ss-durum calis");
    const t = m.durum === "uygulaniyor" ? "Yayına alınıyor" : m.adimlar?.at(-1) || "Düşünüyor";
    r.append(el("span", "think-dot"), el("span", null, `${t}…`));
    return r;
  }
  if (m.durum === "bekliyor") {
    const r = el("div", "ss-durum bekle");
    r.append(el("span", null, `Hazır. Şu an ${m.neden || "sunucu meşgul"}, bitince kendiliğinden uygulanacak.`));
    const b = el("button", "btn ghost sm", "Vazgeç");
    b.type = "button";
    b.onclick = vazgec;
    r.append(b);
    return r;
  }
  if (m.durum === "hata") return el("div", "ss-durum hata", m.hata || "Bir hata oldu, değişiklik uygulanmadı.");
  if (m.durum === "iptal") return el("div", "ss-durum", "Durduruldu, değişiklik uygulanmadı.");
  if (m.durum === "birlesti") return el("div", "ss-durum", "Sonraki değişiklikle birlikte uygulanıyor.");
  if (!n) return null;
  const r = el("div", `ss-durum ${s.uyari ? "bekle" : "tamam"}`);
  r.append(el("span", null, s.uyari || `Yayında, site 1-2 dakika içinde güncellenir.${s.yedek ? " Önceki kodun yedeği alındı." : ""}`));
  const b = el("button", "btn ghost sm", "Sayfayı yenile");
  b.type = "button";
  b.onclick = () => { location.hash = "#studio"; location.reload(); };
  r.append(b);
  return r;
}

function mesaj(m) {
  const row = el("div", `ss-msg ${m.rol}`);
  const box = el("div", "ss-balon");
  if (m.rol === "user") {
    box.append(el("div", "ss-metin duz", m.metin));
  } else {
    if (m.metin && !(m.durum === "calisiyor" && !m.dosyalar?.length)) box.append(govde(m.metin));
    if (m.dosyalar?.length) {
      const f = el("div", "ss-dosyalar");
      for (const x of m.dosyalar) {
        const c = el("span", "ss-dosya", x.yol.split("/").pop());
        c.title = x.yol;
        c.append(el("i", "arti", `+${x.arti}`), el("i", "eksi", `−${x.eksi}`));
        f.append(c);
      }
      box.append(f);
    }
    const s = durumSatiri(m);
    if (s) box.append(s);
  }
  row.append(box, el("small", "ss-saat", m.rol === "ai" ? `${ai.pastLabel(m)} · ${saat(m.t)}` : saat(m.t)));
  return row;
}

function ciz() {
  const liste = $("#ssListe");
  const imza = JSON.stringify(d.mesajlar);
  if (imza !== cizilen) {
    const dipte = liste.scrollHeight - liste.scrollTop - liste.clientHeight < 80;
    cizilen = imza;
    if (d.mesajlar.length) liste.replaceChildren(...d.mesajlar.map(mesaj));
    else {
      const bos = el("div", "ss-bos");
      bos.append(el("b", null, "Sitede neyi değiştirelim?"),
        el("p", null, "Yazdığın değişiklik önce denenir, sorun yoksa yayına alınır. Soru da sorabilirsin."));
      for (const o of ORNEKLER) {
        const b = el("button", "ss-ornek", o);
        b.type = "button";
        b.onclick = () => { kutuyaYaz(o); $("#ssText").focus(); };
        bos.append(b);
      }
      liste.replaceChildren(bos);
    }
    if (dipte || d.mesajlar.at(-1)?.durum === "calisiyor") liste.scrollTop = liste.scrollHeight;
  }
  const y = d.yedek || {};
  const n = (y.liste || []).length;
  const yt = y.son === "admin" ? "Son değişiklik admin'den: ilk düzenlemede yedek alınır"
    : y.son === "studyo" ? "Son değişiklik Stüdyo'dan: yeni yedek alınmaz" : "";
  $("#ssYedek").textContent = [yt, n ? `${n} yedek saklanıyor` : ""].filter(Boolean).join(" · ");
  $("#ssYeni").disabled = !d.mesajlar.length || d.calisiyor || d.bekleyen;
  dugme();
}

function dugme() {
  const b = $("#ssGonder");
  const durur = d.mesajlar.some((m) => ["calisiyor", "kontrol"].includes(m.durum));
  b.classList.toggle("dur", durur);
  b.dataset.is = durur ? "dur" : "gonder";
  const ad = durur ? "Durdur" : "Gönder";
  if (b.dataset.ad !== ad) {
    b.dataset.ad = ad;
    b.innerHTML = icon(durur ? "close" : "up");
    b.title = ad;
    b.setAttribute("aria-label", ad);
  }
  b.disabled = gonderiliyor || (!durur && (d.calisiyor || !$("#ssText").value.trim()));
}

function boy() {
  const t = $("#ssText");
  t.style.height = "auto";
  t.style.height = `${Math.min(t.scrollHeight, 140)}px`;
}

export function sistemAi() {
  if (!ai) return;
  $("#ssAi").querySelectorAll("[data-prov]").forEach((b) => {
    const on = b.dataset.prov === ai.provider();
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  const lv = ai.levels();
  $("#ssTier").replaceChildren(...[1, 2, 3].map((n) => {
    const b = el("button", n === ai.tier() ? "on" : "", lv[n]);
    b.type = "button";
    b.setAttribute("aria-pressed", String(n === ai.tier()));
    b.onclick = () => ai.setTier(n);
    return b;
  }));
  $("#ssText").placeholder = `Mesaj yaz · ${ai.label(ai.provider(), ai.tier())}`;
}

function menu(on) {
  $("#ssMenu").hidden = !on;
  $("#ssAyar").classList.toggle("on", on);
  $("#ssAyar").setAttribute("aria-expanded", String(on));
}

async function yukle() {
  clearTimeout(zaman);
  if (!acik || $("#sheetStudio").hidden) return; // pencere kapandiysa yoklama durur, acilinca openStudio baslatir
  try {
    d = await api("/api/studio/sistem");
    // sayfa tam gonderirken kapandiysa mesaj sunucuya ulasmis olabilir: ayni yazi ikinci kez gonderilmesin
    if (eskiTaslak && d.mesajlar.findLast((m) => m.rol === "user")?.metin === $("#ssText").value.trim()) kutuyaYaz("");
    eskiTaslak = false;
    ciz();
  } catch (e) { /* yeni kod yayina girerken sunucu birkac saniye kapali kalir: denemeye devam */ }
  if (acik && (d.calisiyor || d.bekleyen)) zaman = setTimeout(yukle, d.calisiyor ? 1500 : 8000);
}

async function istek(yol, body) {
  if (gonderiliyor) return false;
  gonderiliyor = true;
  dugme();
  try {
    d = await api(`/api/studio/sistem/${yol}`, { method: "POST", body: body || {} });
    return true;
  } catch (e) {
    toast(e.message, 4000);
    return false;
  } finally {
    gonderiliyor = false;
    ciz();
    yukle();
  }
}

async function gonder() {
  const t = $("#ssText");
  if ($("#ssGonder").dataset.is === "dur") { istek("durdur"); return; }
  const metin = t.value.trim();
  if (!metin || d.calisiyor) return;
  if (await istek("mesaj", { metin, tier: ai.tier() })) {
    if (t.value.trim() === metin) kutuyaYaz(""); // yanit beklenirken yazilan yeni metin silinmez
    $("#ssListe").scrollTop = $("#ssListe").scrollHeight;
  }
}

async function vazgec() {
  if (await confirmBox({ title: "Bekleyen değişiklikten vazgeçilsin mi?", text: "Hazırlanan değişiklik siteye uygulanmaz.", ok: "Vazgeç", cancel: "Kalsın", danger: true })) istek("vazgec");
}

// Mod gorunur/gizli oldu
export function sistemAc(on) {
  acik = on;
  clearTimeout(zaman);
  menu(false);
  if (!on) return;
  sistemAi();
  ciz();
  boy();
  yukle();
}

export function initSistem(baglam) {
  ai = baglam;
  $("#ssText").value = taslakOku();
  eskiTaslak = Boolean($("#ssText").value);
  $("#ssText").oninput = () => { eskiTaslak = false; taslak($("#ssText").value); boy(); dugme(); };
  $("#ssText").onkeydown = (e) => {
    // Telefonda Enter yeni satir; klavyede Enter gonderir
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      if ($("#ssGonder").dataset.is === "gonder") gonder();
    }
  };
  $("#ssGonder").onclick = gonder;
  $("#ssAi").onclick = (e) => {
    const b = e.target.closest("[data-prov]");
    if (b) ai.setProvider(b.dataset.prov);
  };
  $("#ssAyar").innerHTML = icon("sliders");
  $("#ssAyar").onclick = () => menu($("#ssMenu").hidden);
  // Secim dugmeleri yeniden cizildigi icin hedef DOM'dan kopmus olabilir: composedPath'e bakilir
  document.addEventListener("click", (e) => {
    if (!e.composedPath().some((n) => n.id === "ssMenu" || n.id === "ssAyar")) menu(false);
  });
  $("#ssYeni").onclick = () => { menu(false); istek("yeni"); };
  sistemAi();
  ciz();
}
