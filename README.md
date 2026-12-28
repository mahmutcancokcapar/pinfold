# Pinfold

**Pinfold**, tamamen yerel çalışan, bulutsuz ve şifreli bir masaüstü yapışkan not ve kişisel üretkenlik uygulamasıdır.

> Düşüncelerin masanda, verilerin yalnızca sende. Bulut yok, izleme yok; her yerel hesap cihazında kendi AES-256-GCM şifreli kasasında yaşar.

---

## Öne Çıkan Özellikler

### Yapışkan Notlar & Hub
- **Çok Pencereli Yapışkan Notlar:** Her not masaüstünde bağımsız bir pencere olarak açılır; konum, boyut, renk, şeffaflık, her zaman üstte (`Pin`) ve başlığa katlama (`Roll-up`) durumu hatırlanır.
- **Hibrit Editör:** TipTap tabanlı Zengin Metin + Markdown kısayolları (`#`, `-`, `[ ]`, `**kalın**`, kod blokları) ve tek tuşla Düz Metin modu.
- **Türkçe Tam Metin Arama (FTS5):** `ı/İ`, `ş/s`, `ğ/g`, `ç/c`, `ö/o`, `ü/u` duyarsız anlık arama, renk filtresi, etiketler (`#etiket`) ve görev ilerleme göstergesi (`3/7`).
- **Toplu İşlemler & Sürüm Geçmişi:** Hub'da çoklu seçimle arşivleme/silme, otomatik anlık sürüm kayıtları ve tek tıkla geri yükleme.
- **Hatırlatıcılar & PIN Kilidi:** Arka planda çalışan yerel hatırlatıcı zamanlayıcısı, kaçırılan hatırlatıcılar özeti ve hassas notlar için Argon2id PIN kilidi + kurtarma kodu.

### Üretkenlik Araçları
- **Hızlı Not (Quick Capture):** Herhangi bir uygulamadayken anında not düşme (`Alt+Shift+N`).
- **Etkileşimli Ekran Görüntüsü & İşaretleme (`F3`):** Bölge veya tam ekran seçimi, taşınabilir/boyutlandırılabilir ok, dikdörtgen ve metin, kalem, vurgulayıcı ve serbest mozaik sansür fırçası. `Ctrl+C` ile panoya kopyalama veya `Enter` ile panoya kopyalayıp yeni şifreli nota kaydetme.
- **Şifreli Pano Yöneticisi (`Alt+V`):** Son 200 öğeye kadar Türkçe aranabilir pano geçmişi, akıllı tür filtreleri (`Metin`, `Link`, `Kod`, `Görsel`, `Sabitli`), HEX renk önizlemesi, tek tuşla aktif alana otomatik yapıştırma (`Enter`), tek tıkla yapışkan nota dönüştürme ve gizlilik modu (kaydı duraklatma).
- **Tamamen Özelleştirilebilir Genel Kısayollar:** Tüm 5 genel kısayol Ayarlar'dan tek tıkla yeniden atanabilir.

### Gizlilik, Yedekleme & Güncelleme
- **Çoklu Yerel Hesap & Uçtan Uca Yerel Şifreleme:** Her kullanıcı için ayrı profil klasörü (`profiles/<uuid>/`), Argon2id parola türetme, AES-256-GCM şifreli veritabanı alanları ve `.enc` görsel ekleri, Windows DPAPI ile kalıcı oturum ve çıkışta düz metin arama indeksinin silinmesi.
- **Yedekleme & Dışa Aktarma:** Tek tıkla `.zip` tam yedekleme/geri yükleme ve `.md` / `.txt` / `.html` dışa aktarma.
- **İmzalı Otomatik Güncelleme:** GitHub Releases üzerinden Ed25519 imzalı otomatik güncelleme ve güncelleme öncesi otomatik SQLite güvenlik yedeği.

---

## Teknoloji Yığını

| Katman | Teknoloji |
| :--- | :--- |
| Masaüstü Çekirdek | **Tauri 2** (Rust) |
| Arayüz | **React 19**, **TypeScript** (strict), **Tailwind CSS v4** |
| Editör | **TipTap / ProseMirror** |
| Veritabanı | **SQLite** (bundled `rusqlite`, WAL + FTS5) |
| Şifreleme | **Argon2id**, **AES-256-GCM**, **Windows DPAPI** |
| Tipografi & İkonlar | **Plus Jakarta Sans**, **JetBrains Mono**, **Phosphor Icons** |

---

## Varsayılan Genel Kısayollar

*(Tüm genel kısayollar **Ayarlar → Genel Kısayollar** bölümünden değiştirilebilir.)*

| Kısayol | İşlev |
| :--- | :--- |
| `Alt+Shift+N` | Hızlı Not (Quick Capture) |
| `F3` | Ekran Görüntüsü Al & İşaretle |
| `Alt+V` | Pano Geçmişini Aç / Gizle (`Enter` ile aktif alana yapıştırır) |
| `Alt+Shift+H` | Hub'ı Öne Getir / Gizle |
| `Alt+Shift+G` | Açık Not Pencerelerini Topla |

---

## Geliştirme Ortamı Kurulumu

### Gereksinimler
- **Node.js** 22+ ve **pnpm** 12+
- **Rust** stable toolchain (`rustup`, `cargo`, `clippy`)
- **Windows:** Visual Studio C++ Build Tools & WebView2

### Çalıştırma

```bash
pnpm install
pnpm tauri dev
```

### Kalite Kontrolleri & Derleme

```bash
pnpm typecheck
pnpm lint
pnpm build
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Dokümantasyon

- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — Yazılımcılar için kapsamlı teknik mimari, şifreleme modeli, veritabanı şeması, IPC sözleşmesi ve kritik platform notları.
- **[RELEASING.md](./RELEASING.md)** — Yeni sürüm çıkarma, imzalama ve otomatik güncelleme yayınlama kılavuzu.
