# Pinfold — Teknik Mimari ve Geliştirici El Kitabı

Bu doküman, Pinfold kod tabanını devralan veya projeye katkıda bulunacak bir yazılımcının tüm sistemi hızlıca kavraması, güvenlik garantilerini bozmadan yeni özellik eklemesi ve bilinen platform tuzaklarından kaçınması için hazırlanmıştır.

---

## 1. Üst Düzey Mimari

Pinfold, **yerel-öncelikli (local-first)**, sunucusuz bir **Tauri 2 (Rust) + React 19 (TypeScript)** masaüstü uygulamasıdır.

- **Tek gerçek kaynak (Single Source of Truth):** Tüm kalıcı durum Rust tarafındaki SQLite veritabanlarında tutulur. Frontend pencereleri kendi yerel UI durumunu yönetir ve mutasyonları Tauri IPC komutlarıyla Rust'a iletir.
- **Çoklu pencere senkronizasyonu:** Herhangi bir pencere bir notu, ayarı veya pano öğesini değiştirdiğinde Rust arka ucu ilgili Tauri olayını (`pinfold:*`) tüm açık pencerelere yayınlar (`app.emit(...)`).
- **Çoklu giriş noktası (Multi-entry Vite):** Her pencere türü ayrı bir HTML/TSX giriş noktasına sahiptir; böylece yapışkan not veya pano penceresi açılırken yalnızca kendi gerekli bundle'ını yükler.

| Pencere Etiketi | HTML Girişi | TSX Girişi | Görevi |
| :--- | :--- | :--- | :--- |
| `hub` | `hub.html` | `src/entries/hub.tsx` | Ana pencere: giriş ekranı, not listesi/ızgarası, arama, toplu işlemler, ayarlar, kısayollar |
| `note-<uuid>` | `note.html` | `src/entries/note.tsx` | Bağımsız yapışkan not penceresi (TipTap/Plain editör, etiketler, hatırlatıcı, PIN kilidi, geçmiş) |
| `quick-capture` | `quick-capture.html` | `src/entries/quick-capture.tsx` | Her yerden hızlı not girişi |
| `screenshot-overlay` | `screenshot-overlay.html` | `src/entries/screenshot-overlay.tsx` | Tam ekran görüntü seçimi, çizim/metin/serbest sansür düzenleyicisi |
| `image-viewer` | `image-viewer.html` | `src/entries/image-viewer.tsx` | Not içi görseller için tam ekran yakınlaştırılabilir önizleyici |
| `clipboard` | `clipboard.html` | `src/entries/clipboard.tsx` | Aranabilir şifreli pano geçmişi ve otomatik yapıştırma penceresi |

---

## 2. Dizin Yapısı

### Frontend (`src/`)

```text
src/
├── assets/                  # Uygulama logosu (pinfold-logo.png)
├── entries/                 # 6 pencere için React root giriş dosyaları
├── features/
│   ├── auth/                # AuthScreen.tsx (kayıt, giriş, kurtarma kodu ile şifre sıfırlama)
│   ├── clipboard/           # ClipboardApp.tsx (pano arayüzü, klavye navigasyonu, filtreler)
│   ├── editor/              # RichNoteEditor.tsx (TipTap) ve PlainNoteEditor.tsx
│   ├── hub/                 # HubApp, HubTitlebar, NoteCard, SettingsDrawer, ShortcutsModal,
│   │                        # MissedRemindersModal, UpdateBanner
│   ├── image-viewer/        # ImageViewerApp.tsx (zoom/lightbox)
│   ├── note-window/         # NoteWindowApp, ColorPickerPopover, OpacityPopover,
│   │                        # PinLockScreen, ReminderPopover, RevisionDrawer, TagBar
│   ├── quick-capture/       # QuickCaptureApp.tsx
│   └── screenshot/          # ScreenshotOverlayApp.tsx ve annotations.ts (geometri/hit-test/çizim)
└── shared/
    ├── api/pinfold.ts       # Tüm Tauri invoke ve event dinleyicilerinin tipli sarmalayıcısı
    ├── hooks/useTheme.ts    # AppSettings yükleme ve light/dark/system tema senkronizasyonu
    ├── theme/               # tokens.css (Warm Modern Paper CSS değişkenleri) ve palette.ts
    ├── types/note.ts        # Rust modelleriyle birebir eşleşen TypeScript tipleri
    └── utils/sound.ts       # Web Audio API ile yerel hatırlatıcı bildirim sesi
```

### Backend (`src-tauri/src/`)

```text
src-tauri/src/
├── lib.rs                   # Tauri Builder, pinfold-media:// protokolü, state yönetimi, command kaydı
├── main.rs                  # Windows subsystem giriş noktası
├── accounts/mod.rs          # accounts.db yönetimi, kayıt/giriş/şifre değiştirme/kurtarma/hesap silme
├── backup/mod.rs            # .zip yedekleme/geri yükleme ve TipTap JSON → Markdown/TXT/HTML dışa aktarma
├── capture/mod.rs           # xcap ekran yakalama, PNG kodlama/çözme, nota kaydetme ve panoya kopyalama
├── clipboard/mod.rs         # Arka plan pano izleyicisi (700ms), Windows SendInput Ctrl+V otomatik yapıştırma
├── commands/mod.rs          # Tüm #[tauri::command] uç noktaları
├── db/
│   ├── mod.rs               # Database sarmalayıcısı, WAL yapılandırması, FTS5 yeniden oluşturma/temizleme
│   ├── migrations.rs        # Otomatik ön-yedekli SQL migrasyon çalıştırıcısı (v1 → v4)
│   ├── notes_repo.rs        # Not CRUD, Türkçe FTS5 arama, pencere geometrisi, app_settings
│   ├── revisions_repo.rs    # Sürüm geçmişi anlık görüntüleri ve geri yükleme
│   ├── tags_repo.rs         # Etiket ekleme/çıkarma ve sayaç sorguları
│   ├── attachments_repo.rs  # SHA-256 tekilleştirilmiş şifreli ek (.enc) depolama
│   ├── reminders_repo.rs    # Hatırlatıcı oluşturma, erteleme, kaçırılanları işaretleme
│   └── clipboard_repo.rs    # Şifreli pano deposu, tür sınıflandırma, 200 öğe limiti, disk temizliği
├── domain/
│   ├── error.rs             # PinfoldError enum (thiserror + Serialize)
│   ├── models.rs            # Tüm paylaşılan DTO/model struct'ları
│   └── turkish.rs           # Türkçe büyük/küçük harf ve aksan normalizasyonu (İ/ı/ş/ğ/ç/ö/ü)
├── scheduler/mod.rs         # 15 saniyelik hatırlatıcı kontrol döngüsü ve sistem bildirimleri
├── security/
│   ├── mod.rs               # Argon2id PIN/parola hash & doğrulama, kurtarma kodu üretimi
│   └── vault.rs             # VaultKey (256-bit DEK), AES-256-GCM (enc:v1:), Windows DPAPI oturum koruma
├── session/mod.rs           # SessionManager: aktif profil, şifreli DB açma/kapatma, kalıcı DPAPI oturumu
├── shortcuts/mod.rs         # 5 genel kısayolun kaydı, çakışma denetimi ve geri alma (rollback)
├── tray/mod.rs              # Sistem tepsisi ikonu ve menü aksiyonları
├── updater/mod.rs           # Güncelleme öncesi otomatik veritabanı yedeği
└── windows/mod.rs           # Çoklu pencere yaşam döngüsü, monitör sınırlarına çekme, Win32 opaklık
```

---

## 3. Güvenlik ve Şifreleme Mimarisi

Pinfold'da çoklu yerel kullanıcı desteği **tam veri izolasyonu** sağlar:

### Disk Yerleşimi (`%APPDATA%\com.pinfold.app\`)

```text
com.pinfold.app/
├── accounts.db              # Kullanıcı adları, Argon2id şifre hash'leri, sarılmış DEK'ler
├── session.dpapi            # Aktif oturumun Windows DPAPI (CryptProtectData) ile korunan DEK'i
└── profiles/
    └── <account-uuid>/
        ├── pinfold.db       # Kullanıcının kendi SQLite veritabanı
        ├── backups/         # Migrasyon ve güncelleme öncesi otomatik SQLite yedekleri
        └── attachments/     # AES-256-GCM ile şifrelenmiş görseller (*.enc ve clip-*.png.enc)
```

### Kriptografi Akışı

1. **Hesap oluşturma:**
   - Rastgele 256-bit **DEK** (Data Encryption Key) üretilir.
   - Kullanıcının parolası **Argon2id** ile türetilerek DEK'i sarar (`wrapped_dek_password`).
   - Tek seferlik **kurtarma kodu** üretilir ve ayrı bir Argon2id türetmesiyle DEK'i sarar (`wrapped_dek_recovery`).
2. **Alan ve dosya şifreleme:**
   - Not başlığı, içerik JSON/metni, revizyonlar ve pano metinleri **AES-256-GCM** ile şifrelenip `enc:v1:<base64(nonce || ciphertext)>` biçiminde saklanır.
   - Görsel ekleri ham bayt düzeyinde AES-256-GCM ile şifrelenip `.enc` uzantısıyla diske yazılır.
3. **Kalıcı oturum (Windows DPAPI):**
   - Giriş yapıldığında çözülen DEK, `CryptProtectData` (Windows DPAPI) ile mevcut Windows kullanıcısına bağlanarak `session.dpapi` dosyasına yazılır.
   - Uygulama yeniden açıldığında parola sormadan oturumu sürdürür; **Çıkış Yap** dendiğinde `session.dpapi` silinir ve bellek içi anahtar `zeroize` edilir.
4. **Arama indeksi (FTS5) güvenliği:**
   - Oturum açıkken `notes_fts` yalnızca kilitli olmayan ve silinmemiş notlar için bellek içi DEK ile doldurulur.
   - **Çıkış yapıldığında** `Database::clear_search_index()` çalışır; `notes_fts` tamamen temizlenir ve `PRAGMA wal_checkpoint(TRUNCATE)` ile diskte düz metin bırakılmaz.
5. **Bellek içi görsel çözme (`pinfold-media://`):**
   - Şifreli `.enc` görseller diske düz metin olarak açılmaz. `lib.rs` içinde kayıtlı özel `pinfold-media://` URI protokolü isteği yakalar, aktif oturumun DEK'iyle dosyayı bellekte çözer ve `Access-Control-Allow-Origin: *` başlığıyla doğrudan WebView'e döner.
   - Ekran görüntüsü overlay'i de 10 MB'lık base64 IPC yerine geçici ekran görüntüsünü `pinfold-media://localhost/__pending_screenshot__.png` üzerinden anında sunar.

---

## 4. Veritabanı ve Migrasyon Sistemi

Migrasyonlar `src-tauri/migrations/` altındadır ve `src-tauri/src/db/migrations.rs` içinde `include_str!` ile derleme zamanında gömülür:

| Sürüm | Dosya | İçerik |
| :--- | :--- | :--- |
| `1` | `0001_initial.sql` | `notes`, `note_windows`, `notes_fts` (FTS5), `app_settings` |
| `2` | `0002_v02_features.sql` | `note_revisions`, `tags`, `note_tags`, `attachments`, görev sayaçları |
| `3` | `0003_v03_features.sql` | `note_reminders`, `is_locked`, `opacity`, `is_collapsed`, `expanded_height` |
| `4` | `0004_clipboard.sql` | `clipboard_items` (`kind`, `content`, `preview`, `image_file`, `content_hash`, `is_pinned`) |

**Önemli kural:** Yeni migrasyon eklerken:
1. `src-tauri/migrations/0005_<ad>.sql` dosyasını oluştur.
2. `src-tauri/src/db/migrations.rs` içindeki `MIGRATIONS` dizisine ekle.
3. Mevcut bir migrasyon dosyasını **asla değiştirme**; `run_migrations()` şema sürümünü yükseltmeden önce otomatik olarak `backups/pre-migration-*.db` yedeği alır.

---

## 5. IPC Sözleşmesi ve Olaylar (Events)

Frontend yalnızca `src/shared/api/pinfold.ts` üzerinden Rust ile konuşur; doğrudan `invoke()` çağrıları component'lere dağılmamalıdır.

### Yayınlanan Olaylar (`app.emit`)

| Olay Adı | Payload | Tetikleyen |
| :--- | :--- | :--- |
| `pinfold:notes-changed` | `noteId: string` | Not oluşturma, güncelleme, arşiv, çöp, geri yükleme, etiket, revizyon |
| `pinfold:note-updated` | `Note` | Tekil not penceresi senkronizasyonu |
| `pinfold:settings-changed` | `AppSettings` | Tema, kısayol, opaklık veya diğer ayar değişiklikleri |
| `pinfold:reminder-fired` | `ReminderWithNote` | Zamanı gelen hatırlatıcı (ses + bildirim) |
| `pinfold:missed-reminders` | `ReminderWithNote[]` | Uygulama kapalıyken kaçırılan hatırlatıcı listesi |
| `pinfold:auth-changed` | `Account \| null` | Giriş, çıkış veya hesap silme |
| `pinfold:clipboard-changed` | `id: string` | Yeni pano kaydı, sabitleme, silme veya temizleme |

---

## 6. Kritik Platform Kuralları ve Tuzaklar (Mutlaka Oku)

Bu proje Windows WebView2 ve React 19 üzerinde gerçek ortamda test edilerek aşağıdaki kritik kurallar oturtulmuştur. Yeni özellik eklerken bunlara kesinlikle uyulmalıdır:

1. **Windows WebView2 Pencere Oluşturma Deadlock'u:**
   - Senkron (`pub fn`) bir Tauri komutu içinden veya ana thread'deki tray/global shortcut callback'inden doğrudan `WebviewWindowBuilder::build()` çağırmak Windows'ta WebView2'yi kilitler (beyaz donuk pencere).
   - **Kural:** Yeni pencere oluşturan tüm Tauri komutları **`pub async fn`** olmalı; tray ve global shortcut callback'lerindeki pencere açma çağrıları **`std::thread::spawn`** içine sarılmalıdır.

2. **Gizli WebView2 (`visible: false`) ve `requestAnimationFrame`:**
   - Beyaz parlama (flash) olmaması için `note`, `quick-capture` ve `clipboard` pencereleri `visible: false` ile oluşturulup React ilk kez mount olduğunda gösterilir.
   - Chromium/WebView2 gizli pencerelerde `requestAnimationFrame`'i duraklatır. Bu yüzden pencereyi göstermek için **asla `requestAnimationFrame` kullanma**; `window.setTimeout(() => void getCurrentWindow().show().then(...), 0)` kullan.

3. **React 19 `<StrictMode>` Çift Effect Çalıştırması:**
   - Geliştirme modunda `useEffect` iki kez çalışır. Async bir `useEffect` temizliğinde (`!active`) asla pencere kapatma gibi yıkıcı bir yan etki çağırma (`if (!active) return;` şeklinde erken dön).

4. **Windows Otomatik Yapıştırma (`Alt+V` → `Enter`):**
   - `windows::open_clipboard_window` çağrıldığında, pano penceresi odağı almadan hemen önce `GetForegroundWindow()` ile önceki pencerenin `HWND`'si `ClipboardWatcherState` içine kaydedilir.
   - `copy_clipboard_item(..., auto_paste: true)` çağrıldığında pano penceresi kapatılır, `SetForegroundWindow` ile odak geri verilir ve `SendInput` ile `Ctrl+V` gönderilir.

5. **Windows PowerShell 5.1 & `pnpm` v12:**
   - `pnpm-workspace.yaml` içindeki `allowBuilds: { esbuild: true }` satırı `esbuild` ikilisinin derlenebilmesi için gereklidir; silinmemelidir.

---

## 7. Tasarım Sistemi ve Kod Standartları

- **Estetik:** *Warm Modern Paper* — CSS değişkenleri `src/shared/theme/tokens.css` içinde tanımlıdır (`--hub-bg`, `--hub-surface`, `--hub-sidebar`, `--hub-accent`, vb.). Sabit renk kodları yerine mümkün olduğunca bu değişkenleri kullan.
- **Köşe Yuvarlatma:** Tüm kart, input, buton ve pencerelerde keskin mimari **`rounded-md` (`6px`)** standardı kullanılır.
- **Tipografi:** Yerel olarak paketlenmiş `@fontsource-variable/plus-jakarta-sans` (arayüz) ve `@fontsource-variable/jetbrains-mono` (kod/kısayol/HEX). İnternet bağlantısı gerekmez.
- **İkonlar:** Yalnızca `@phosphor-icons/react` kullanılır (`lucide-react` projede yoktur).
- **Kod Kalitesi:**
  - TypeScript `strict` modda, sıfır `any`, sıfır ESLint uyarısı.
  - Rust tarafında `cargo clippy --all-targets -- -D warnings` sıfır uyarı vermelidir.
  - Gereksiz/açıklayıcı olmayan yorum satırları eklenmez; kod kendi kendini anlatacak şekilde modüler yazılır.

---

## 8. Testler, CI/CD ve Yayınlama

### Birim Testleri (`cargo test`)
Şu an **21 birim testi** aşağıdaki kritik akışları doğrular:
- Türkçe normalizasyon ve FTS5 prefix sorgusu
- Not CRUD, Türkçe arama, çöp kutusu, kilitli notun FTS5'ten dışlanması
- Etiketleme ve SHA-256 ek tekilleştirme
- Büyük silme anlık görüntüsü (revision snapshot) ve geri yükleme
- Hatırlatıcı kaçırılma tespiti, erteleme ve tetikleme
- Pano sınıflandırma (`color`, `link`, `code`, `text`) ve tekilleştirme
- Argon2id PIN/parola doğrulama, AES-256-GCM şifreleme, DEK sarma ve DPAPI oturum koruma
- İki şifreli profilin izolasyonu ve çıkışta FTS5 temizliği
- Hesap kayıt, giriş, şifre değiştirme, kurtarma kodu ve kalıcı silme
- v1 veritabanından otomatik ön-yedekli migrasyon
- TipTap JSON → Markdown dönüştürme ve `.zip` yedekleme/geri yükleme roundtrip
- Ekran dışına taşan pencerenin ana monitöre çekilmesi

### CI/CD Yayınlama
`.github/workflows/release.yml` dosyası `v*` tag'i gönderildiğinde otomatik olarak tüm frontend/Rust kontrollerini çalıştırır, imzalı Windows NSIS kurulum sihirbazını ve `latest.json` dosyasını oluşturup GitHub Releases'a yükler. Ayrıntılı sürüm adımları için **[RELEASING.md](./RELEASING.md)** dosyasına bakın.

---

## 9. Yeni Özellik Ekleme Rehberi (Nasıl Yapılır?)

Projeye yeni bir özellik eklerken aşağıdaki adım adım kontrol listelerini izleyin:

### A. Yeni Bir Tauri IPC Komutu Ekleme
1. **Rust model/DTO:** Gerekliyse `src-tauri/src/domain/models.rs` içine `#[serde(rename_all = "camelCase")]` ile struct ekleyin.
2. **Komut fonksiyonu:** `src-tauri/src/commands/mod.rs` içine `#[tauri::command]` fonksiyonu yazın.
   - Pencere açıyorsa **mutlaka `pub async fn`** yapın.
   - Aktif kullanıcı veritabanına `sessions.active_db()?` üzerinden erişin.
   - Başka pencereleri ilgilendiren bir değişiklik yaptıysanız ilgili `pinfold:*` olayını `app.emit(...)` ile yayınlayın.
3. **Kayıt:** `src-tauri/src/lib.rs` içindeki `tauri::generate_handler![...]` listesine komutu ekleyin.
4. **Frontend tipi & istemcisi:** `src/shared/types/note.ts` içine TypeScript tipini, `src/shared/api/pinfold.ts` içine `pinfoldApi` metodunu ekleyin.

### B. Yeni Bir Pencere Türü Ekleme
1. Kök dizine `<pencere>.html` ve `src/entries/<pencere>.tsx` dosyalarını ekleyin.
2. `vite.config.ts` içindeki `rollupOptions.input` nesnesine yeni HTML girişini ekleyin.
3. `src-tauri/capabilities/default.json` içindeki `"windows"` dizisine pencere etiketini ekleyin (aksi halde Tauri izin hatası verir).
4. `src-tauri/src/windows/mod.rs` içinde pencere açma fonksiyonunu yazın:
   - Beyaz parlama olmaması için `.visible(false)` ile oluşturun.
   - React bileşeni mount olduğunda `window.setTimeout(() => void getCurrentWindow().show().then(() => void getCurrentWindow().setFocus()), 0)` ile görünür yapın.
5. Oturum kapanınca pencerenin kapanması için `commands/mod.rs` içindeki `logout_account` ve `delete_current_account` fonksiyonlarına `close_<pencere>_window(&app)` çağrısını ekleyin.

### C. Yeni Veritabanı Tablosu veya Kolon Ekleme
1. `src-tauri/migrations/0005_<aciklama>.sql` dosyasını oluşturun (eski migrasyon dosyalarına dokunmayın).
2. `src-tauri/src/db/migrations.rs` içindeki `MIGRATIONS` sabitine yeni sürümü ekleyin.
3. Kullanıcı metni içeren her kolonu yazarken `self.encrypt_field(...)`, okurken `key.decrypt_string(...)` ile şifreleyip çözün.
4. `src-tauri/src/db/` altında ilgili repo modülüne en az bir `#[cfg(test)]` birim testi ekleyin.

### D. Yeni Ayar (`AppSettings`) Ekleme
1. `src-tauri/src/domain/models.rs` → `AppSettings`, `Default` ve `UpdateSettingsInput` struct'larına alanı ekleyin.
2. `src-tauri/src/db/notes_repo.rs` → `get_settings` ve `update_settings` match/if bloklarına SQLite `app_settings` anahtarını ekleyin.
3. `src/shared/types/note.ts` ve `src/shared/hooks/useTheme.ts` (`DEFAULT_SETTINGS`) dosyalarını güncelleyin.
4. `src/features/hub/SettingsDrawer.tsx` içine kontrolü ekleyin.

### E. Commit / PR Öncesi Zorunlu Kontrol Listesi
Her değişiklikten sonra aşağıdaki 5 komutun **sıfır hata ve sıfır uyarı** ile geçmesi zorunludur:

```powershell
pnpm typecheck
pnpm lint
pnpm build
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

