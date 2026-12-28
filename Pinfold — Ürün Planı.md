# Pinfold — Ürün Planı

28 Aralık 2026 · Taslak

## Pinfold nedir?

Pinfold, Windows ve macOS için geliştirilecek, bulutsuz ve tamamen yerel çalışan bir yapışkan not ve kişisel not yönetimi uygulamasıdır. Klasik yapışkan notların hızını; bağımsız not pencereleri, üç modlu editör, merkezi yönetim paneli (Hub), yerel hatırlatıcılar, şeffaflık ve katlama kontrolleri ve PIN’li not kilidiyle birleştirir.

Hesap açmak veya sunucuya bağlanmak gerekmez. Veriler kullanıcının cihazında kalır.

## Ne işe yarar?

- **Dikkat dağıtmadan not tutma:** Kod yazarken, tasarım yaparken veya toplantıdayken tek kısayolla not alınır. Not istenirse şeffaf ya da her zaman üstte durur.
- **Dağınık notları toplama:** Pencereyi kapatmak notu silmez. Not Hub’da aranır, etiketlenir, arşivlenir ve geri çağrılır.
- **Görev ve zaman takibi:** Kontrol listeleri 3/7 gibi ilerleme gösterir. Hatırlatıcı zamanı gelince not penceresi öne çıkar.
- **Mahremiyet ve taşınabilirlik:** Hassas notlar PIN ile korunur, yedekler yerel olarak alınır.
- **Çoklu ekran düzeni:** Konum, boyut, opaklık ve katlanma durumu korunur. Monitör değiştiğinde pencereler tek tıkla toplanır.

## İçerik ve özellikler

### Merkezi Yönetim Paneli (Hub)

- Liste ve kart görünümü, tam metin arama, renk ve etiket filtreleri.
- Notları açma, öne getirme, gizleme, arşivleme, çöp kutusu ve geri yükleme.
- Varsayılan renk ve opaklık, açık notları geri yükleme, sistem tepsisi/menü çubuğu davranışı.
- Yerel yedekleme ve .md, .txt, .html olarak dışa aktarma.

### Yapışkan not pencereleri

- Her not için bağımsız pencere; konum, boyut ve her zaman üstte durumu saklanır.
- Başlık çubuğuna (gerekirse 3/7 özetiyle) katlama ve önceki yüksekliğe dönme.
- Not bazında veya genel opaklık ayarı.
- Üst barda renk seçici, sabitleme, Hub’a dönüş ve gizleme.

### Üç modlu editör

- **Zengin metin:** Kalın, italik, altı çizili, liste, vurgu, bağlantı.
- **Markdown:** Hızlı sözdizimi ve temiz Markdown çıktısı.
- **Düz metin:** Log, komut ve kopyala-yapıştır için biçimsiz metin.

### Ek özellikler

- **Hatırlatıcı ve alarm:** Bildirim, isteğe bağlı ses, erteleme ve pencereyi öne getirme.
- **Kaçırılan hatırlatıcılar:** Bilgisayar uykudayken veya kapalıyken zamanı geçen alarmlar, uyanışta ya da uygulama açılışında tek bir listede gösterilir. Kullanıcı her birini erteleyebilir, notunu açabilir veya tamamlandı sayabilir.
- **Sistemle birlikte başlatma:** Uygulama oturum açılışında tepside sessizce başlar; böylece hatırlatıcılar ve Quick Capture yeniden başlatmadan sonra da çalışır. Ayarlardan kapatılabilir ve kapatıldığında bunun etkisi kullanıcıya belirtilir.
- **Kontrol listesi ilerlemesi:** Tamamlanan ve toplam görev özeti.
- **Görsel yapıştırma:** Panodaki görseller yerel ek klasörüne hash’li adla kaydedilir.
- **Quick Capture:** Global kısayolla küçük pencere açılır, Enter ile kaydedilir.
- **Kilitli not:** Hub’da önizleme maskelenir, açık pencerede içerik gizlenir, hareketsizlikte otomatik kilitlenir; şifreleme isteğe bağlıdır.

### Sürüm geçmişi ve kısayol ayarı

- **Eski sürümlere dönme:** Notun önceki hâlleri belirli aralıklarla ve büyük silmelerden önce saklanır. Kullanıcı bir sürümü önizleyip geri yükleyebilir; mevcut hâl de geçmişte kalır. Kilitli notların geçmişi de aynı korumaya tabidir.
- **Quick Capture kısayolu:** Ayarlardan değiştirilebilir. Kısayol sisteme kaydedilemezse kullanıcı uyarılır ve başka bir tuş birleşimi seçer.

## Teknolojiler

| Katman | Teknoloji | Sorumluluk |
| --- | --- | --- |
| Masaüstü ve sistem | Rust (Tauri 2) | Pencereler, global kısayol, tepsi, otomatik başlatma, zamanlayıcı, dosyalar |
| Arayüz | TypeScript + React | Hub, not pencereleri, Quick Capture, kilit ekranı |
| Stil | CSS / Tailwind | Temalar, renk paletleri, kontrast, animasyonlar |
| Editör | TipTap / ProseMirror | Üç editör modu ve görev sayımı |
| Veritabanı | SQLite | Notlar, pencere durumları, etiketler, hatırlatıcılar, ek bilgileri |
| Güvenlik | Rust kripto ve OS anahtarlığı | PIN doğrulama, anahtar türetme, şifreleme |

Görseller veritabanında değil, ayrı bir ekler klasöründe tutulur.

## Teknoloji kararları

Tauri 2, SQLite ve TipTap, küçük, yerel ve sistemle sık konuşan bu uygulama için uygundur.

- **Tauri 2:** Global kısayol, otomatik başlatma, bildirim, tek örnek çalışma ve SQL için resmî eklentiler kullanılır.
- **React:** TipTap örneği ve hazır bileşen bulmak kolaydır. Ekip Svelte’i özellikle iyi biliyorsa karar yeniden değerlendirilebilir.
- **Zamanlayıcı Rust tarafında:** Gizli pencerelerde arayüz zamanlayıcıları gecikebilir. Hatırlatıcı saatleri SQLite’ta tutulur, açılışta ve uyanışta yeniden kontrol edilir.
- **Bildirimler erken denenir:** Masaüstünde “ertele” gibi bildirim düğmeleri sınırlı olabilir. Gerekirse erteleme not penceresine konur.
- **İki platformda test:** Windows WebView2, macOS WKWebView kullanır; görünüm ve editör davranışı farklılaşabilir.
- **Electron alternatifi:** Rust bilinmiyorsa ve hızlı çıkmak öncelikse daha kolaydır, ancak daha fazla bellek ve disk harcar. Çok pencereli bu uygulamada tercih Tauri’dir.

### Karar öncesi prototip

- [ ] 20 şeffaf ve her zaman üstte pencere aç.
- [ ] Bir global kısayol ve bir bildirim dene.
- [ ] Windows ve macOS’ta çalıştır, bellek kullanımını ölç.

## Otomatik güncelleme

Pinfold kendini uygulama içinden günceller; kullanıcı eski sürümü silip yeniden kurmaz. Yöntem, Tauri 2’nin resmî güncelleme eklentisi ve GitHub Releases’tir.

### Kullanıcı ne görür

1. Uygulama açılışta ve günde bir kez yeni sürümü kontrol eder.
2. Yeni sürüm varsa “Güncelle” ve “Sonra” seçenekleri çıkar. Not yazarken zorla yeniden başlatma olmaz.
3. “Güncelle” seçilince bekleyen notlar kaydedilir, yedek alınır, güncelleme kurulur ve uygulama yeniden açılır.

### Veri kaybını önleme

- Veritabanı ve ekler kurulum klasöründe değil, işletim sisteminin uygulama veri klasöründe tutulur.
- Uygulama kimliği sürümler arasında değiştirilmez; böylece aynı veri klasörü kullanılır.
- Veritabanı yapısı numaralı geçiş (migration) adımlarıyla değişir. Geçişten önce otomatik yedek alınır.
- Geçiş başarısız olursa işlem geri alınır, veriler korunur ve kullanıcıya bildirilir.
- Her sürüm, eski sürümün verisiyle güncellenerek test edildikten sonra yayımlanır.

### Yayımlama tarafı

- Yeni sürüm etiketi gönderilince GitHub Actions Windows ve macOS paketlerini üretip yayımlar.
- Güncellemeler dijital olarak imzalanır. İmza anahtarı güvenli biçimde yedeklenmelidir; kaybolursa kurulu uygulamalar güncellenemez.
- Sorunsuz kurulum için macOS’ta Apple imzası ve onayı (ücretli geliştirici hesabı) gerekir. İmzasız Windows kurulumunda SmartScreen uyarısı çıkabilir.
- İnternet yalnızca güncelleme kontrolü ve indirme için kullanılır; not verisi gönderilmez. Kontrol ayarlardan kapatılabilir.

## Önerilen geliştirme aşamaları

| Sürüm | Kapsam | Tamamlanma ölçütü |
| --- | --- | --- |
| v0.1 | Not pencereleri, editörün temeli, otomatik kayıt, konum hatırlama, sabitleme, basit Hub ve arama, otomatik güncelleme ve veritabanı geçişi | Yeniden açılışta ve güncelleme sonrasında notlar kayıpsız ve yerinde gelir |
| v0.2 | Quick Capture ve kısayol ayarı, sürüm geçmişi, tepsi, sistemle başlatma, üç editör modu, kontrol listesi, görsel yapıştırma, yedekleme ve geri yükleme | Yeniden başlatma sonrası kısayol çalışır; yedek geri yüklenebilir |
| v0.3 | Hatırlatıcılar, kaçırılan hatırlatıcılar, PIN kilidi, katlama, opaklık | Uyku ve kapalılık sonrası hiçbir hatırlatıcı atlanmaz |

## Dikkat edilecek riskler

- **Editör modları:** Modlar arası geçişte biçim kaybolabilir; dönüşüm kuralları baştan belirlenmeli.
- **Türkçe arama:** I/ı ve İ/i eşleşmesi için normalize edilmiş arama metni gerekir.
- **Bellek:** Çok sayıda açık pencere erken test edilmeli.
- **macOS:** Şeffaf pencereler ve tam ekran uygulamaların üstünde kalma ek native çalışma gerektirebilir.
- **PIN:** Unutulan PIN için kurtarma yolu kararlaştırılmalı. Kilitli içerik arama indeksine düz metin olarak sızmamalı.
