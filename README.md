<div align="center">
  <img src="./public/pinfold-logo.png" alt="Pinfold Logo" width="76" />
  <h1>Pinfold</h1>
  <p><strong>Düşüncelerin masanda, verilerin yalnızca sende.</strong></p>
  <p>
    Bulutsuz, izlemesiz, <strong>AES-256-GCM şifreli</strong> masaüstü yapışkan notlar,
    etkileşimli ekran görüntüsü &amp; MP4 video kaydı ve aranabilir pano yöneticisi.
  </p>

  <p>
    <a href="https://github.com/mahmutcancokcapar/pinfold/releases/latest">
      <img src="https://img.shields.io/github/v/release/mahmutcancokcapar/pinfold?label=En%20Son%20S%C3%BCr%C3%BCm&color=e58e3c&style=for-the-badge" alt="Latest Release" />
    </a>
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-26231e?style=for-the-badge" alt="Platforms" />
    <img src="https://img.shields.io/badge/Gizlilik-%25100%20Yerel%20%26%20%C5%9Eifreli-2e4a38?style=for-the-badge" alt="Local and Encrypted" />
  </p>

  <p>
    <a href="https://github.com/mahmutcancokcapar/pinfold/releases/latest"><strong>⬇️ Pinfold'u İndir (Windows &amp; macOS)</strong></a>
    &nbsp;·&nbsp;
    <a href="#ozellikler">Özellikler</a>
    &nbsp;·&nbsp;
    <a href="#kurulum">Kurulum</a>
    &nbsp;·&nbsp;
    <a href="#kisayollar">Kısayollar</a>
  </p>
</div>

<br />

<p align="center">
  <img src="./docs/screenshots/hub-and-note.jpg" alt="Pinfold Hub ve Yapışkan Not Penceresi" width="100%" />
</p>

---

## Neden Pinfold?

Günlük çalışırken aldığımız hızlı notlar, ekran görüntüleri, kısa demo videoları ve kopyaladığımız metinler genellikle birbirinden kopuk uygulamalara ve bulut sunucularına dağılır. **Pinfold**, bunların hepsini tek bir hafif (~5 MB), hızlı ve tamamen yerel masaüstü uygulamasında birleştirir:

- **Bulut yok, hesap zorunluluğu yok, telemetri yok:** Her yerel hesap cihazında kendi şifreli klasöründe yaşar.
- **Gerçek yerel şifreleme:** Notlar, revizyonlar, pano geçmişi, görsel ve video ekleri **Argon2id + AES-256-GCM** ile şifrelenir.
- **Sıcak, dikkat dağıtmayan tasarım:** *Warm Modern Paper* renk paleti, 7 farklı kağıt rengi, açık/koyu tema ve ayarlanabilir pencere şeffaflığı.
- **Otomatik güncelleme:** Yeni sürümler imzalı olarak uygulama içinden tek tıkla kurulur; güncelleme öncesi veritabanı otomatik yedeklenir.

---

<a id="ozellikler"></a>
## Öne Çıkan Özellikler

### 1. Çok Pencereli Yapışkan Notlar & Hub
- Her not masaüstünde bağımsız pencere olarak açılır; konumu, boyutu, rengi, şeffaflığı, **Her Zaman Üstte (Pin)** ve **Başlığa Katlama (Roll-up)** durumu hatırlanır.
- **Hibrit Editör & Verimlilik Araçları:** Markdown kısayolları (`#`, `-`, `[]`, `**kalın**`, kod blokları), görev ilerleme sayacı (`2/3`), görsel/video yapıştırma, tek tuşla **Düz Metin** modu, **Not İçi Arama (`Ctrl+F`)**, **Not İçi Anlık Hesaplama** (`1450 + 20%` → `Tab`), sessiz **kelime/karakter sayacı** ve **Not Başlığında Mini Odak Sayacı** (`Ctrl+Shift+T`).
- **Yerleşik Şablonlar & Tekrarlı Hatırlatıcılar:** Tek tıkla **Günlük Plan**, **Toplantı Notu**, **Teknik / Bug Notu** veya **Görev Listesi** başlat; hatırlatıcıları **Her gün**, **Hafta içi** veya **Haftalık** tekrarlayacak şekilde kur.
- **Türkçe Tam Metin Arama:** `ı/İ`, `ş/s`, `ğ/g`, `ç/c`, `ö/o`, `ü/u` duyarsız anlık arama, renk filtreleri, `#etiket` sistemi, toplu seçim ve sürüm geçmişi.

### 2. Hassas Notlar İçin PIN Kilidi & Yerel Hesap İzolasyonu
Aynı bilgisayarı paylaşan farklı kişiler kendi yerel hesaplarıyla giriş yapabilir. Hassas notlarını ayrıca PIN ile kilitleyebilir, tek tıkla kilidi açabilirsin. Kilitli notlar arama indeksinden de otomatik dışlanır.

<p align="center">
  <img src="./docs/screenshots/pin-lock.jpg" alt="Pinfold PIN Kilidi" width="100%" />
</p>

### 3. Şifreli ve Aranabilir Pano Yöneticisi
Kopyaladığın son 200 metin, kod parçası, link, HEX renk ve görsel şifreli olarak saklanır.
- **`Alt+V` (macOS: `⌥V`)** ile her yerden aç, Türkçe ara, **`Enter`** ile doğrudan aktif metin alanına yapıştır.
- Sık kullandığın şifre, IBAN veya komutları **sabitle** ve **etiket ekle** (ör. *"Sunucu SSH"*).
- Tek tıkla **Yapışkan Nota Dönüştür** veya hassas bir kopyalama öncesi **Duraklat** (gizlilik modu).

<p align="center">
  <img src="./docs/screenshots/clipboard.png" alt="Pinfold Pano Yöneticisi" width="520" />
</p>

### 4. Etkileşimli Ekran Görüntüsü, Yerel OCR, Renk Seçici & MP4 Ekran Videosu
Tek tuşla ekranın tamamını veya seçtiğin bir bölgeyi yakala; **Fotoğraf**, **Video** veya **Renk Al** modunda çalış:
- **Fotoğraf modu & Yerel OCR:** Taşınabilir/boyutlandırılabilir **ok, dikdörtgen, çember, metin, vurgulayıcı, kalem** ve **serbest mozaik sansür fırçası**. **Metni Çıkar** ile internet olmadan (Windows `OcrEngine` / macOS `Vision`) seçili bölgeden metin oku, önizlemede düzenle, panoya kopyala veya yeni nota kaydet. `Ctrl+C` (`⌘C`) ile görseli panoya kopyala, `Enter` ile yeni şifreli nota kaydet.
- **Büyüteçli Renk Seçici (Eyedropper):** `F3` üst barından veya Pano penceresinden açılan 11×11 piksellik büyüteçle ekrandaki herhangi bir pikselin `#HEX` (sol tık) veya `rgb(...)` (`Shift+Tıkla`) kodunu anında panoya kopyala.
- **MP4 Video kaydı (FFmpeg'siz, yerel donanım kodlayıcısı):**
  - 30/60 FPS yüksek kaliteli **H.264 + AAC `.mp4`**, isteğe bağlı **fare imleci** ve sol/sağ tık animasyonlu **tıklama halkası (Click Ripple)**.
  - Bağımsız **Mikrofon** ve **Sistem Sesi** kontrolü (4 kombinasyonun tamamı + kayıt sırasında canlı mikrofon susturma).
  - **Videoda görünmeyen yüzen kontrol barı** (Duraklat/Devam Et, Çizim Modu, Durdur).
  - **Kayıt öncesi ve sırasında canlı işaretleme:** 2.4 sn solan **lazer kalem**, ok, dikdörtgen, çember, vurgulayıcı ve serbest mozaik sansür fırçası; sağ tıkla anında çizimden çıkıp arka plandaki uygulamayı kullanmaya devam et.
  - Kayıt sonrası hızlı **video önizleme**, diske **MP4 kaydetme** veya **AES-256-GCM şifreli yapışkan nota** gömme.

<p align="center">
  <img src="./docs/screenshots/screenshot-tool.png" alt="Pinfold Ekran Görüntüsü ve Video İşaretleme" width="100%" />
</p>

---

<a id="kurulum"></a>
## Kurulum

En güncel sürümü **[GitHub Releases](https://github.com/mahmutcancokcapar/pinfold/releases/latest)** sayfasından indirebilirsin:

- **Windows:** `Pinfold_x.x.x_x64-setup.exe` dosyasını indirip çalıştır. Türkçe kurulum sihirbazı yönetici izni gerektirmeden kurulumu tamamlar.
- **macOS (Apple Silicon & Intel):** `Pinfold_x.x.x_universal.dmg` dosyasını indirip **Pinfold**'u **Applications** klasörüne sürükle.
  > **Not (macOS):** Uygulama ücretsiz açık kaynak dağıtıldığı için ilk açılışta Apple Gatekeeper uyarısı çıkarsa terminalde bir kez `xattr -cr /Applications/Pinfold.app` çalıştırman yeterlidir.

---

<a id="kisayollar"></a>
## Varsayılan Kısayollar

*(Tüm genel kısayollar **Ayarlar → Genel Kısayollar** bölümünden tek tıkla değiştirilebilir.)*

| İşlev | Windows | macOS |
| :--- | :--- | :--- |
| Hızlı Not (Quick Capture) | `Alt+Shift+N` | `⌥⇧N` |
| Ekran Görüntüsü & Video Kaydı | `F3` | `⌥⇧S` |
| Pano Geçmişi (Aç / Yapıştır) | `Alt+V` | `⌥V` |
| Hub'ı Öne Getir / Gizle | `Alt+Shift+H` | `⌥⇧H` |
| Açık Not Pencerelerini Topla | `Alt+Shift+G` | `⌥⇧G` |
| Yeni Not / Hub Ara / Ayarlar / Kısayollar | `Ctrl+N` / `K` / `,` / `/` | `⌘N` / `K` / `,` / `/` |
| Not İçi Ara / Odak Sayacı | `Ctrl+F` / `Ctrl+Shift+T` | `⌘F` / `⌘⇧T` |

---

## Geliştiriciler İçin

Pinfold, **Tauri 2 (Rust)**, **React 19**, **TypeScript (strict)**, **Tailwind CSS v4**, **TipTap** ve **SQLite (WAL + FTS5)** ile geliştirilmiştir.

```bash
pnpm install
pnpm tauri dev
```

Doğrulama ve test komutları:

```bash
pnpm typecheck && pnpm lint && pnpm build
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```
