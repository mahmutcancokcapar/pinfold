# Pinfold — Sürüm ve Otomatik Güncelleme Kılavuzu

Pinfold, **GitHub Releases** ve **Tauri Updater** üzerinden imzalı otomatik güncelleme desteğiyle çalışır.

## Yeni Sürüm Nasıl Yayınlanır?

Yeni bir sürüm çıkarmak için (örneğin `0.3.0` → `0.3.1` veya `1.0.0`) aşağıdaki 3 adımı izlemen yeterlidir:

### 1. Sürüm Numarasını Güncelle

Üç dosyadaki sürüm numarasını aynı yeni sürüme çek:

- `package.json` → `"version": "0.3.1"`
- `src-tauri/tauri.conf.json` → `"version": "0.3.1"`
- `src-tauri/Cargo.toml` → `version = "0.3.1"`

### 2. Değişiklikleri Commit Et

```powershell
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml
git commit -m "chore: bump version to 0.3.1"
```

### 3. Tag Oluştur ve GitHub'a Gönder

```powershell
git push origin main
git tag v0.3.1
git push origin v0.3.1
```

## Push Sonrası Ne Olur?

1. `.github/workflows/release.yml` workflow'u `v*` tag'ini görünce otomatik tetiklenir.
2. GitHub Actions (`windows-latest`):
   - `pnpm typecheck`, `pnpm lint` ve `cargo test` kontrollerini çalıştırır.
   - Türkçe NSIS kurulum sihirbazını (`Pinfold_0.3.1_x64-setup.exe`) derler.
   - `TAURI_SIGNING_PRIVATE_KEY` ile paketi kriptografik olarak imzalar (`.sig`).
   - `latest.json` manifest dosyasını oluşturup **GitHub Releases** sayfasında yayınlar.
3. Kullanıcılardaki kurulu Pinfold uygulamaları:
   - **Açılışta (3 saniye sonra)** ve uygulama açık kaldığı sürece **24 saatte bir** `latest.json` dosyasını otomatik kontrol eder.
   - Yeni sürüm bulunduğunda Hub'ın en üstünde **"Yeni Pinfold sürümü hazır: v0.3.1 — Neler yeni? — Güncelle"** bildirimi görünür. **Neler yeni?** bölümünde GitHub Release açıklamasına yazdığın sürüm notları gösterilir.
   - Kullanıcı **Güncelle** butonuna bastığında önce mevcut SQLite veritabanının güvenlik yedeği alınır, paket indirilip sessizce kurulur ve uygulama otomatik yeniden başlatılır.

## Önemli Güvenlik Notları

- **İmza Anahtarı (`pinfold.key`):** Yerel makinede `C:\Users\<kullanıcı>\.tauri\pinfold.key` konumunda tutulur ve **asla** git reposuna eklenmez.
- GitHub'da **Settings → Secrets and variables → Actions** altında `TAURI_SIGNING_PRIVATE_KEY` olarak tanımlı olmalıdır.
- Bu anahtar kaybedilirse mevcut kurulu uygulamalar yeni sürümlerin imzasını doğrulayamaz; güvenli bir yerde yedeğini saklayın.
