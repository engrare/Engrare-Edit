// Karakter kadrosu: 3D animasyon filmlerinde oynayan karakterler. Liste, ozellestirme, yeni karakter, onizleme (sunucu ~15 sn'de uretir).
import { $, API, api, el, enc, toast } from "./api.js";
import { confirmBox } from "./dialog.js";

let D = null, sec = null, tas = null, zaman = 0;
const img = (k, boy) => `${API}/api/studio/kadro/${enc(k.id)}/foto?boy=${boy ? 1 : 0}&v=${k.ozet}`;
const KAYDIR = [["yas", "Yaş"], ["kilo", "Kilo"], ["kas", "Kas"], ["boy", "Boy"]];

export function kadroListe() { return (D?.liste || []).filter((k) => !k.gizli); }
export async function kadroYukle() { D = await api("/api/studio/kadro"); return D; }

export async function kadroAc() {
  try { await kadroYukle(); } catch (e) { toast(e.message, "err"); return; }
  ciz(); izle(); kutuphane();
}

function izle() {
  clearTimeout(zaman);
  if (!D?.liste.some((k) => k.uretiliyor)) return;
  zaman = setTimeout(async () => {
    try { await kadroYukle(); listeCiz(); onizle(); } catch { /* sonraki turda */ }
    izle();
  }, 2500);
}

function ciz() {
  const n = $("#stCastNote");
  n.hidden = D.hazir; n.textContent = D.hazir ? "" : `3D animasyon motoru hazır değil: ${D.neden}`;
  const y = $("#stCastNew"); if (y) y.hidden = !!D.sabit;
  listeCiz();
  if (sec && !D.liste.some((k) => k.id === sec)) sec = null;
  formCiz();
}

function listeCiz() {
  $("#stCastGrid").replaceChildren(...D.liste.map((k) => {
    const b = el("button", `cast-card${k.id === sec ? " on" : ""}${k.gizli ? " off" : ""}`); b.type = "button";
    const f = el("div", "cast-img");
    if (k.hazir) { const i = el("img"); i.src = img(k); i.alt = k.ad; i.loading = "lazy"; f.append(i); }
    if (k.uretiliyor || !k.hazir) f.append(el("span", "cast-wait", k.uretiliyor ? "Hazırlanıyor…" : k.hata ? "Üretilemedi" : "İlk kullanımda hazırlanır"));
    b.append(f, el("b", "", k.ad), el("small", "muted", k.gizli ? "Kadro dışı" : k.rol));
    b.onclick = () => { sec = k.id; tas = null; listeCiz(); formCiz(); $("#stCastEdit").scrollIntoView({ behavior: "smooth", block: "nearest" }); };
    return b;
  }));
}

const alan = (ad, ic) => { const f = el("label", "field"); f.append(el("div", "field-head", ad), ic); return f; };
function secim(op, v, cb) {
  const s = el("select", "text-input");
  for (const [k, t] of Object.entries(op)) { const o = el("option", "", t); o.value = k; o.selected = k === v; s.append(o); }
  s.onchange = () => cb(s.value); return s;
}
function renk(v, cb, bos) {
  const w = el("div", "cast-color"), i = el("input"); i.type = "color"; i.value = v || "#888888"; i.oninput = () => { cb(i.value); if (r) r.hidden = false; }; w.append(i);
  let r = null;
  if (bos) { r = el("button", "btn ghost sm", "Orijinal renk"); r.type = "button"; r.hidden = !v; r.onclick = () => { cb(""); r.hidden = true; }; w.append(r); }
  return w;
}

function onizle() {
  const k = D.liste.find((x) => x.id === sec), b = $("#stCastPrev");
  if (!b) return;
  if (!k) { b.replaceChildren(el("span", "cast-wait", "Kaydedince önizleme hazırlanır")); return; }
  const L = [];
  if (k.hazir) for (const t of [0, 1]) { const i = el("img"); i.src = img(k, t); i.alt = `${k.ad} ${t ? "tam boy" : "yakın"}`; L.push(i); }
  if (k.uretiliyor || !k.hazir) L.push(el("span", "cast-wait", k.uretiliyor ? "Yeni görünüm hazırlanıyor (~15 sn; video üretiliyorsa birkaç dakika)…" : k.hata || "İlk kullanımda hazırlanır"));
  b.replaceChildren(...L);
}

function formCiz() {
  const box = $("#stCastEdit"), k = tas || D.liste.find((x) => x.id === sec);
  box.hidden = !k;
  if (!k) return;
  if (k.sabit) {   // 2. nesil hazir kadro: yalniz gosterilir
    const b = el("div", "st-card-head"), pr = el("div", "cast-prev"); b.append(el("b", "", k.ad)); pr.id = "stCastPrev";
    box.replaceChildren(b, pr, el("p", "muted", k.rol)); onizle(); return;
  }
  const S = D.secenek, t = tas = JSON.parse(JSON.stringify(k)), yeni = !D.liste.some((x) => x.id === t.id);
  const giy = Object.fromEntries(Object.entries(S.takim).filter(([, v]) => v.cinsiyet === t.cinsiyet).map(([a, v]) => [a, v.ad]));
  const ad = el("input", "text-input"); ad.value = t.ad; ad.maxLength = 40; ad.oninput = () => { t.ad = ad.value; };
  const rol = el("input", "text-input"); rol.value = t.rol; rol.maxLength = 200; rol.placeholder = "Örn: genç kadın, 27, enerjik; sevgili, arkadaş"; rol.oninput = () => { t.rol = rol.value; };
  const cin = el("div", "st-seg");
  for (const [v, l] of [[1, "Erkek"], [0, "Kadın"]]) {
    const b = el("button", t.cinsiyet === v ? "on" : "", l); b.type = "button";
    b.onclick = () => { if (t.cinsiyet === v) return; t.cinsiyet = v; t.biyik = t.sakal = 0; t.ten_renk = ""; t.takim = Object.entries(S.takim).find(([, x]) => x.cinsiyet === v)[0]; t.ten = Object.keys(S.ten[String(v)])[0]; formCiz(); }; cin.append(b);
  }
  const kay = KAYDIR.map(([a, l]) => { const r = el("input"); r.type = "range"; [r.min, r.max] = S.sayi[a]; r.step = 0.01; r.value = t[a]; r.oninput = () => { t[a] = Number(r.value); }; return alan(l, r); });
  const kil = (a, l) => { const r = el("input"); r.type = "range"; [r.min, r.max] = S.sayi[a] || [0, 1]; r.step = 0.05; r.value = t[a] || 0; r.oninput = () => { t[a] = Number(r.value); }; return alan(l, r); };
  const iki = (...x) => { const d = el("div", "st-row"); d.append(...x); return d; };
  const pr = el("div", "cast-prev"); pr.id = "stCastPrev";
  const kaydet = el("button", "btn primary", yeni ? "Karakteri oluştur" : "Kaydet ve önizle"); kaydet.type = "button"; kaydet.onclick = () => gonder(t, kaydet);
  const alt = el("div", "cast-act"); alt.append(kaydet);
  if (!yeni) {
    const kop = el("button", "btn ghost", "Kopyasını çıkar"); kop.type = "button"; kop.onclick = () => { tas = { ...JSON.parse(JSON.stringify(t)), id: kimlik(`${t.ad} 2`), ad: `${t.ad} 2`, hazir_kadro: false }; sec = null; listeCiz(); formCiz(); };
    const giz = el("button", "btn ghost", t.gizli ? "Kadroya al" : "Kadrodan çıkar"); giz.type = "button"; giz.onclick = () => { t.gizli = !t.gizli; gonder(t, giz); };
    const sl = el("button", "btn ghost", k.hazir_kadro ? "İlk haline döndür" : "Sil"); sl.type = "button"; sl.onclick = () => sil(k); alt.append(kop, giz, sl);
  }
  const bas = el("div", "st-card-head"); bas.append(el("b", "", yeni ? "Yeni karakter" : t.ad));
  box.replaceChildren(bas, pr, iki(alan("Ad", ad), alan("Cinsiyet", cin)), alan("Kim? (hikâye yazarı buna göre rol verir)", rol), iki(kay[0], kay[1]), iki(kay[2], kay[3]),
    iki(alan("Ten", secim(S.ten[String(t.cinsiyet)], t.ten, (v) => { t.ten = v; })), alan("Kaş", secim(S.kas_kili, t.kas_kili, (v) => { t.kas_kili = v; }))),
    iki(alan("Saç", secim(S.sac, t.sac, (v) => { t.sac = v; })), alan("Saç rengi", renk(t.sac_renk, (v) => { t.sac_renk = v; }))),
    iki(alan("Göz rengi", renk(t.goz_renk, (v) => { t.goz_renk = v; }, true)), alan("Ten rengi", renk(t.ten_renk, (v) => { t.ten_renk = v; }, true))),
    ...(t.cinsiyet === 1 ? [iki(kil("biyik", "Bıyık"), kil("sakal", "Sakal"))] : []),
    iki(alan("Kıyafet", secim(giy, t.takim, (v) => { t.takim = v; })), alan("Üst giysi rengi", renk(t.ust_renk, (v) => { t.ust_renk = v; }, true))),
    iki(alan("Gözlük", secim(S.gozluk, t.gozluk, (v) => { t.gozluk = v; })), alan("Şapka", secim(S.sapka, t.sapka, (v) => { t.sapka = v; }))), alan("Ayakkabı", secim(S.ayakkabi, t.ayakkabi, (v) => { t.ayakkabi = v; })), alt);
  onizle();
}

const kimlik = (ad) => {
  const t = ad.toLocaleLowerCase("tr").replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[c]).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 18) || "karakter";
  let k = t, n = 2; while (D.liste.some((x) => x.id === k)) k = `${t}_${n++}`; return k;
};

export function kadroYeni() {
  if (!D) return;
  const o = D.liste.find((k) => k.id === "emre") || D.liste[0]; sec = null; tas = { ...JSON.parse(JSON.stringify(o)), id: "yeni", ad: "Yeni karakter", rol: "", hazir_kadro: false, gizli: false };
  listeCiz(); formCiz(); $("#stCastEdit").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function gonder(t, b) {
  if (!t.ad.trim()) { toast("Karaktere bir ad ver", "err"); return; }
  b.disabled = true;
  try {
    if (!D.liste.some((x) => x.id === t.id)) t.id = kimlik(t.ad);
    const { id, ozet, hazir, hazir_kadro, uretiliyor, hata, ...g } = t;
    const r = await api(`/api/studio/kadro/${enc(id)}`, { method: "PUT", body: g });
    sec = r.id; tas = null; await kadroYukle(); ciz(); izle(); toast(r.uretiliyor ? "Kaydedildi, önizleme hazırlanıyor" : "Kaydedildi");
  } catch (e) { toast(e.message, "err"); } finally { b.disabled = false; }
}

async function sil(k) {
  const ok = await confirmBox({ title: k.hazir_kadro ? `${k.ad} ilk haline dönsün mü?` : `${k.ad} silinsin mi?`, text: k.hazir_kadro ? "Yaptığın görünüm değişiklikleri silinir." : "Bu karakter yeni videolarda kullanılamaz. Hazır videolar etkilenmez.", ok: k.hazir_kadro ? "Döndür" : "Sil" });
  if (!ok) return;
  try { await api(`/api/studio/kadro/${enc(k.id)}`, { method: "DELETE" }); if (!k.hazir_kadro) sec = null; tas = null; await kadroYukle(); ciz(); izle(); } catch (e) { toast(e.message, "err"); }
}

// Varlik kutuphanesi: Google Drive'daki CC0 dokular, HDRI'lar ve modeller. Filmlerde "ara: ..." ile kullanilir.
let kutTur = "", kutZaman = 0, kutNo = 0;
const TUR = { "": "Hepsi", model: "Eşya", doku: "Doku", hdri: "Işık" };
export async function kutuphane() {
  const g = $("#stLibGrid"), q = $("#stLibQ"), no = ++kutNo;
  if (!g) return;
  if (!q.dataset.bagli) {
    q.dataset.bagli = "1"; q.oninput = () => { clearTimeout(kutZaman); kutZaman = setTimeout(kutuphane, 300); };
    $("#stLibTur").replaceChildren(...Object.entries(TUR).map(([k, l]) => { const b = el("button", k === kutTur ? "on" : "", l); b.type = "button"; b.onclick = () => { kutTur = k; for (const x of b.parentNode.children) x.classList.toggle("on", x === b); kutuphane(); }; return b; }));
  }
  try {
    const d = await api(`/api/studio/film/varlik?q=${enc(q.value.trim())}&tur=${kutTur}`);
    if (no !== kutNo) return;
    $("#stLibNote").textContent = `${d.toplam.model} eşya, ${d.toplam.doku} doku, ${d.toplam.hdri} ışık · ${String(d.gb).replace(".", ",")} GB · Google Drive`;
    g.replaceChildren(...(d.liste.length ? d.liste.map((x) => {
      const c = el("div", "lib-card"), f = el("div", "lib-img");
      if (x.foto) { const i = el("img"); i.src = `${API}/api/studio/film/varlik/${enc(x.ad)}/foto`; i.alt = ""; i.loading = "lazy"; f.append(i); }
      c.append(f, el("small", "", x.ad.replace(/_/g, " "))); c.title = (x.etiket || []).join(", "); return c;
    }) : [el("small", "muted", "Bulunamadı. Başka bir sözcük dene.")]));
  } catch (e) { $("#stLibNote").textContent = e.message; }
}
