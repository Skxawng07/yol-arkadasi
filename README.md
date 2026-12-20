# Yol Arkadaşı

Motosiklet sürücüleri için Android ve iPhone yol asistanı · An Android and iPhone road companion for motorcyclists

> **Yeni: iPhone sürümü (deneysel).** App Store olmadan, SideStore ile kendi Apple ID'nle ücretsiz kurulur. · **New: iPhone version (experimental).** Install it free with SideStore and your own Apple ID, no App Store.
>
> [![iPhone'a kurulum](https://img.shields.io/badge/iPhone%27a_kurulum-SideStore-283c36?logo=apple&logoColor=white)](#iphone-deneysel) [![Install on iPhone](https://img.shields.io/badge/Install_on_iPhone-SideStore-283c36?logo=apple&logoColor=white)](#iphone-experimental)

**[⬇️ İndir / Download](../../releases/latest)** · [Instagram](https://www.instagram.com/yolarkadasiapp/) · [X](https://x.com/yolarkadasiapp)

[Türkçe](#türkçe) · [English](#english)

---

## Türkçe

[![iPhone'a kurulum](https://img.shields.io/badge/iPhone%27a_kurulum-SideStore-283c36?logo=apple&logoColor=white)](#iphone-deneysel)

Yol Arkadaşı rotanı planlar, molalarını hatırlatır, sürüş boyunca sesli yol tarifi verir ve kaza algılarsa acil kişilerine konumunu gönderir. Uygulama Türkçe ve İngilizce kullanılabilir; dil ilk açılışta seçilir, sonra ana sayfadan değiştirilebilir.

### Kullanım rehberi

[Ekran görüntüleriyle adım adım kullanım rehberi](KULLANIM.md)

### Videolar

- [Kullanım rehberi videosu (TR)](../../releases/download/v1.0.1/YolArkadasi_Kullanim_Rehberi_16x9_TR.mp4) · uygulamayı adım adım anlatır, 3 dk 27 sn
- [Tanıtım filmi (TR)](../../releases/download/v1.0.1/YolArkadasi_Tanitim_90s_16x9_TR.mp4) · 90 sn
- [Kısa tanıtım (TR)](../../releases/download/v1.0.1/YolArkadasi_Tanitim_30s_16x9_TR.mp4) · 30 sn

Dikey (9:16, telefon ve Instagram için; kullanım rehberinin dikeyi 2 dk 56 sn) ve kare (1:1) sürümler [v1.0.1 sürüm sayfasında](../../releases/tag/v1.0.1).

### Kurulum

1. [Releases](../../releases) sayfasından en son `YolArkadasi.apk` dosyasını telefona indir.
2. Dosyayı aç. Android "bilinmeyen kaynaklardan yükleme" izni isterse bu kurulum için izin ver.
3. İlk açılışta dili seç ve kısa tanıtım turunu izle.
4. Konum (her zaman), bildirim ve SMS izinlerini ver. Bunlar ekran kilitliyken mola uyarıları ve kaza algılama için gerekli.

### iPhone (deneysel)

iPhone için App Store sürümü yok. Her sürümün dosyalarında imzasız bir `YolArkadasi.ipa` bulunur; onu [SideStore](https://docs.sidestore.io) ile kendi ücretsiz Apple ID'nle imzalayıp kurarsın.

- **Sınırlar:** Kaza algılama ve yatış açısı yalnızca uygulama açıkken çalışır. Kaza mesajı kendiliğinden gitmez: Mesajlar uygulaması açılır, Gönder'e senin basman gerekir. Navigasyon, sesli tarif, kamera uyarısı ve sürüş kaydı çalışır.
- **İlk kurulum:** Bilgisayara [iloader](https://iloader.app) kur (Windows'ta önce iTunes gerekir). iPhone'u kabloyla bağla, iloader'da Apple ID'nle giriş yapıp SideStore'u yükle. iPhone'da Ayarlar > Genel > VPN ve Aygıt Yönetimi'nden Apple ID'ne güven, Ayarlar > Gizlilik ve Güvenlik > Geliştirici Modu'nu aç. App Store'dan LocalDevVPN'i kur ve bağlan. SideStore'u açıp aynı Apple ID ile giriş yap.
- **Uygulamayı kur:** `YolArkadasi.ipa` dosyasını Safari ile indir, SideStore'da My Apps > **+** ile seç.
- **Her hafta yenile:** Ücretsiz hesapta uygulama 7 gün geçerlidir. Wi‑Fi'ye bağlıyken LocalDevVPN'i aç, SideStore > My Apps'te uygulamanın yanındaki gün sayacına dokun. Süre geçerse uygulama açılmaz, kayıtların silinmez; yenileyince yine açılır.
- Ücretsiz hesapla aynı anda en fazla 3 uygulama (SideStore dahil) kurulabilir. iOS 16.4 veya üstü gerekir.

### Hızlı başlangıç

1. **Güvenlik:** Sürüş sekmesindeki "Güvenlik ve yatış açısı" kartında acil kişinin numarasını yaz. İstersen kendi acil durum mesajını da yaz; boş bırakırsan hazır mesaj gider. Telefonu tutucuya takıp yatış açısını bir kez kalibre et.
2. **Planla:** Plan sekmesinde başlangıcı ve varışı seç, "Güzergâhı hesapla"ya dokun. Ya da Tur sekmesinden bulunduğun yerden çıkan bir halka seç.
3. **Sür:** Sürüş sekmesinde sürüşü başlat. Plan yapmadan çıkacaksan "Rotasız sürüşe başla"ya dokun.
4. **Bitir ve paylaş:** Sürüşü bitirince kayıt Geçmiş'e eklenir. Kaydı açıp "Hikâye kartı" ile paylaş ya da GPX olarak dışa aktar.

### Neler yapar

- **Bu mevsim için bir rota:** Kayıtlı planın yokken ana sayfada, bulunduğun yerden 500–750 km uzakta o mevsimde güzel olan bir rota önerilir. "Başka öner" ile değiştir, "Bu rotayı planla" ile planlamaya başla. Yer değiştirince öneri de yenilenir.
- **Ana sayfada hava:** Çıkış noktandaki hava, uygulamaya ve ana sayfaya her gelişinde yenilenir. İnternet kesilirse son tahmin saate göre ilerleyerek ekranda kalır.
- **Nereye gidiyoruz?** Plan yapmadan bir yer yaz; navigasyon bulunduğun yerden başlar. İl ve ilçelerin yanında işletme ve sokak adreslerini de bulur. 300 km'den uzun yollarda mola ve konaklama planı önerir.
- **Yolculuk planı:** Başlangıç, varış ve en fazla 3 durak seç. Güzergâh, saatlik ve 4 saatlik molalar, konaklama ve tahmini varış hesaplanır. Ücretsiz yol ve en kısa / en hızlı / manzaralı rota tercihi yapılabilir. Planların kaydedilir; istediğin zaman bulunduğun yerden yeniden başlatırsın.
- **Konaklamadan sonra sabah çıkış:** Çıkış saati gün doğumuna ve yolun ilk 70 km'sindeki hava tahminine göre önerilir. İstersen konaklama süresini kendin yazarsın.
- **Tur planla:** Kısa (1–3 sa), orta (2–5 sa), uzun (4–6 sa) veya keşif turu seç. Bulunduğun yerden çıkıp farklı bir yoldan dönen halkalar önerilir; keşif turu yakındaki tarihî ve manzaralı yerleri kendisi seçer.
- **Sürüş asistanı:** Sesli yol tarifi, rotadan çıkınca yeniden hesaplama, mola ve konaklama uyarıları, hız kamerası uyarısı, yakındaki akaryakıt, tuvalet ve motosiklet servisi. Sürüş ekranında bulunduğun yolun motosiklet hız sınırı bir tabela olarak gösterilir: sınırın altındayken beyaz, sınıra yaklaşınca sarı, sınırı aşınca kırmızı. Harita gece kendiliğinden koyulaşır; rota Google, Yandex veya Apple haritada da açılabilir.
- **Ekran kilitliyken de çalışır:** Yol tarifi, mola uyarıları, konum kaydı ve kaza algılama ekran kapalıyken sürer.
- **Mola, yakıt, konaklama, trafik:** Her duruş ayrı sayılır. Yakıt ve trafik beklemesi mola hakkından düşmez; uzun süre hareketsiz kalırsan trafik beklemesi kendiliğinden başlar.
- **Rotasız sürüş:** Plan yapmadan "Rotasız sürüşe başla" de. Gittiğin yol, molalar, duruşlar, hız ve yatış yine kaydedilir; hız sınırı tabelası ve bulunduğun yerin sonraki saatlerdeki hava tahmini gösterilir.
- **Yolun havası:** Güzergâh üstündeki noktaların hava tahmini, oradan geçeceğin saate göre. Buzlanma, yağış ve kuvvetli rüzgâr gibi riskler ayrıca uyarılır.
- **Güvenlik:** Kaza algılanınca alarm çalar. İptal edilmezse acil kişilerine SMS gider. Mesajı kendin yazabilirsin; sonuna konum bağlantın her zaman eklenir. Mesaj birine ulaşmazsa yalnızca o kişiye yeniden denenir.
- **Önceden dene:** "Kaza uyarısını dene" alarmı SMS göndermeden gösterir. "Deneme SMS'i gönder" acil kişilerine gerçek bir deneme mesajı yollar ve kaç kişiye ulaştığını söyler.
- **Yatış açısı:** Telefonu bir kez kalibre et; sağa ve sola en fazla yatışın kaydedilir.
- **Yol defteri:** Biten yolculuklar duruşlarıyla kaydedilir; hikâye kartı veya GPX olarak paylaşılabilir. Kayıtlar yalnızca telefonda tutulur.
- **Sürüş hikâyesi:** Her sürüş için sürüş süresi, toplam süre, en uzun kesintisiz sürüş, mesafe, ortalama ve en yüksek hız, sağa ve sola en fazla yatış, mola sayısı ve süresi, gece sürüşü, başlangıç ve bitiş saati, en yüksek rakım, toplam tırmanış ve en düşük–en yüksek sıcaklık. Rakım ve sıcaklık sürüşten sonra GPS izinden bulunur; kaydı internet varken bir kez açman yeterli (sıcaklık son 92 gün için).
- **Demo sürüşü:** Yola çıkmadan mola akışını dene. Kayıtlı planınla, yoksa sana önerilen rotayla başlar.
- **Türkçe ve İngilizce:** Ekranlar ve sesli uyarılar seçtiğin dilde.

### Önemli

- Telefonu yalnızca güvenli bir yerde dururken kullan.
- Hız sınırı, yol tabelası haritada yoksa yol türünden tahmin edilir (motosiklet: yerleşim içi 50, şehirlerarası 80, bölünmüş yol 90, otoyol 100 km/sa). Her zaman yoldaki levhalara uy.
- Kaza algılama bir yardımcıdır; her kazayı algılayacağı garanti edilemez.

---

## English

[![Install on iPhone](https://img.shields.io/badge/Install_on_iPhone-SideStore-283c36?logo=apple&logoColor=white)](#iphone-experimental)

Yol Arkadaşı plans your route, reminds you to take breaks, gives voice directions while you ride and texts your location to your emergency contacts after a crash. The app works in Turkish and English; you pick the language on first launch and can change it later on the home screen.

### User guide

[Step-by-step guide with screenshots (Turkish screens)](KULLANIM.md)

### Videos

- [User guide video (EN)](../../releases/download/v1.0.1/YolArkadasi_Kullanim_Rehberi_16x9_EN.mp4) · the app step by step, 3 min 27 s
- [Promo film (EN)](../../releases/download/v1.0.1/YolArkadasi_Tanitim_90s_16x9_EN.mp4) · 90 s
- [Short promo (EN)](../../releases/download/v1.0.1/YolArkadasi_Tanitim_30s_16x9_EN.mp4) · 30 s

Vertical (9:16, for phones and Instagram; the vertical user guide is 2 min 56 s) and square (1:1) versions are on the [v1.0.1 release page](../../releases/tag/v1.0.1).

### Install

1. Download the latest `YolArkadasi.apk` from [Releases](../../releases) to your phone.
2. Open it. If Android asks to allow installs from unknown sources, allow it for this install.
3. On first launch, choose your language and watch the short intro tour.
4. Grant location (all the time), notification and SMS permissions. They are needed for break alerts and crash detection with the screen locked.

### iPhone (experimental)

There is no App Store version. Every release has an unsigned `YolArkadasi.ipa`; sign and install it with your own free Apple ID using [SideStore](https://docs.sidestore.io).

- **Limits:** Crash detection and lean angle only work while the app is open. The crash message is not sent by itself: Messages opens and you tap Send. Navigation, voice directions, camera warnings and ride recording work.
- **First setup:** Install [iloader](https://iloader.app) on your computer (on Windows, install iTunes first). Connect the iPhone by cable, sign in to iloader with your Apple ID and install SideStore. On the iPhone, trust your Apple ID in Settings > General > VPN & Device Management and turn on Settings > Privacy & Security > Developer Mode. Install LocalDevVPN from the App Store and connect. Open SideStore and sign in with the same Apple ID.
- **Install the app:** Download `YolArkadasi.ipa` in Safari and pick it in SideStore under My Apps > **+**.
- **Refresh every week:** With a free account the app is valid for 7 days. On Wi‑Fi, turn on LocalDevVPN and tap the day counter next to the app in SideStore > My Apps. If it runs out, the app will not open but your records stay; refresh and it opens again.
- A free account allows at most 3 apps at once (SideStore included). Requires iOS 16.4 or later.

### Quick start

1. **Safety:** In the "Safety and lean angle" card on the Ride tab, enter your emergency contact's number. You can also write your own emergency message; if you leave it empty, a default message is sent. Put the phone in its mount and calibrate the lean angle once.
2. **Plan:** On the Plan tab pick a start and a destination and tap "Calculate route". Or pick a loop from where you are on the Tour tab.
3. **Ride:** Start the ride on the Ride tab. To go without a plan, tap "Start a ride without a route".
4. **Finish and share:** When you finish, the ride is saved to History. Open it and share it with "Story card" or export it as GPX.

### Features

- **A route for this season:** With no saved plan, the home screen suggests a route that is lovely this season, 500–750 km from where you are in Türkiye. "Suggest another" changes it, "Plan this route" starts planning. Move, and the idea follows.
- **Weather on the home screen:** The weather at your starting point refreshes each time you open the app or the home screen. If the internet drops, the last forecast stays and moves with the clock.
- **Where are we going?** Type a place without making a plan and navigation starts from where you are. It finds provinces, districts, businesses and street addresses. For trips over 300 km it suggests a break and overnight plan.
- **Trip planning:** Pick a start, a destination and up to 3 stops. The route, hourly and 4-hour breaks, overnight stays and the estimated arrival are calculated. Choose toll-free roads and the shortest, fastest or scenic route. Plans are saved, and you can start one again from wherever you are.
- **Morning departure after a night's stay:** The departure time is suggested from sunrise and the forecast for the first 70 km. Or set the length of the stay yourself.
- **Tour planning:** Pick a short (1–3 h), medium (2–5 h), long (4–6 h) or discovery tour. You get loops that leave from where you are and return by another road; a discovery tour picks historic and scenic places nearby by itself.
- **Ride assistant:** Voice directions, recalculation when you leave the route, break and overnight alerts, speed camera warnings, and nearby fuel, toilets and motorcycle service. The ride screen shows the motorcycle speed limit for the road you are on as a road sign: white below the limit, yellow close to it, red above it. The map turns dark at night, and the route can also be opened in Google, Yandex or Apple maps.
- **Works with the screen locked:** Directions, break alerts, location recording and crash detection keep running with the screen off.
- **Breaks, fuel, overnight, traffic:** Each kind of stop is counted on its own. Fuel and traffic do not use up your break time; a long standstill starts a traffic wait by itself.
- **Ride without a route:** Tap "Start a ride without a route" with no plan. Your track, breaks, stops, speed and lean are still recorded, and you see the speed limit sign and the weather for the coming hours where you are.
- **Weather on the road:** Forecasts for points along your route, for the time you will pass them. Risks such as ice, rain and strong wind are flagged.
- **Safety:** After a detected crash an alarm sounds. If it is not cancelled, your emergency contacts get an SMS. You can write the message yourself; your location link is always added. If the message does not reach someone, only that person is retried.
- **Try it first:** "Test the crash alert" shows the alarm without sending an SMS. "Send a test SMS" sends your emergency contacts a real test message and tells you how many it reached.
- **Lean angle:** Calibrate the phone once; your maximum lean right and left is recorded.
- **Road log:** Finished trips are saved with their stops and can be shared as a story card or GPX file. Records stay on your phone only.
- **Ride story:** For each ride: riding time, total time, longest non-stop stretch, distance, average and top speed, maximum lean right and left, number and length of breaks, night riding, start and end time, highest altitude, total climb, and lowest–highest temperature. Altitude and temperature are looked up from the GPS track after the ride; open the ride once while online (temperature covers the last 92 days).
- **Demo ride:** Try the break flow without setting off. It uses your saved plan, or else the route suggested to you.
- **Turkish and English:** Screens and voice alerts follow the language you choose.

### Important

- Use the phone only when stopped somewhere safe.
- Where the map has no posted limit, the speed limit is estimated from the road type (motorcycles in Türkiye: 50 in town, 80 on two-way rural roads, 90 on divided roads, 100 km/h on motorways). Always follow the road signs.
- Crash detection is an aid; it cannot be guaranteed to detect every crash.

---

## Build from source / Kaynaktan derleme

Requires Node.js 20+, JDK 17 and the Android SDK.

```sh
npm install
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

The APK is written to `android/app/build/outputs/apk/release/`. Run the tests with `node --test src/*.test.mjs` and type-check with `npx tsc --noEmit`.

## Data / Veri

Map © OpenStreetMap contributors · Tiles: OpenFreeMap · Routing and road data: Valhalla · Place search: Photon · Weather: Open-Meteo / ECMWF IFS (CC BY 4.0) · Provinces and districts: TurkiyeAPI · Boundaries: geoBoundaries
