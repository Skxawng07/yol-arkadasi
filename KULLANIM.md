# Yol Arkadaşı · Kullanım rehberi

Sürüm 1.0.4 · Ekranlar uygulamanın kendisinden alındı.

1. [Kurulum ve ilk açılış](#1-kurulum-ve-ilk-açılış)
2. [Ana sayfa](#2-ana-sayfa)
3. [Yolculuk planla](#3-yolculuk-planla)
4. [Tur planla](#4-tur-planla)
5. [Sürüşe başla: Nereye, planlı veya rotasız](#5-sürüşe-başla)
6. [Sürüş ekranı](#6-sürüş-ekranı)
7. [Mola, yakıt, konaklama](#7-mola-yakıt-konaklama)
8. [Sürüşü bitir](#8-sürüşü-bitir)
9. [Geçmiş ve sürüş hikâyesi](#9-geçmiş-ve-sürüş-hikâyesi)
10. [Güvenlik ve yatış açısı](#10-güvenlik-ve-yatış-açısı)
11. [Yolun havası](#11-yolun-havası)
12. [İpuçları](#12-ipuçları)

> Telefonu yalnızca güvenli bir yerde dururken kullan. Hız sınırı bilgisi ve kaza algılama yardımcıdır; yoldaki levhalar ve kendi dikkatin her zaman önce gelir.

---

## 1. Kurulum ve ilk açılış

1. [Releases](../../releases/latest) sayfasından `YolArkadasi.apk` dosyasını telefona indir ve aç. Android "bilinmeyen kaynaklardan yükleme" izni isterse bu kurulum için izin ver.
2. Eski bir sürüm kuruluysa yenisi üzerine kurulur; kayıtların silinmez.
3. İlk açılışta dili seç. Dili sonra ana sayfadan değiştirebilirsin; sesli uyarılar da seçtiğin dilde olur.
4. **İzinleri onayla** penceresi açılır. **İzinleri ver**e dokun ve sırayla:
   - Konum: "Uygulamayı kullanırken" seç.
   - Konum · her zaman: Android ayar sayfası açılır. **Her zaman izin ver**i seç ve geri dön. Bu izin, ekran kilitliyken mola uyarıları ve kaza algılama için gerekli.
   - Bildirimler: izin ver.

   Bir izni daha önce "Bir daha sorma" diyerek reddettiysen **Telefon ayarlarını aç** düğmesi seni doğrudan ayarlara götürür. İzinler eksik kaldıkça uygulama her açılışta hatırlatır ve üstte turuncu bir uyarı gösterir.
5. Kısa tanıtım turu başlar. **İleri** ile gezebilir ya da **Turu geç** diyebilirsin.

<p>
<img src="docs/rehber/01-dil.jpg" width="240" alt="Dil seçimi">
<img src="docs/rehber/02-izinler.jpg" width="240" alt="İzinleri onayla penceresi">
<img src="docs/rehber/03-tanitim-turu.jpg" width="240" alt="Tanıtım turu">
</p>

## 2. Ana sayfa

Ana sayfada **Yolculuk planla** düğmesi, bulunduğun konumdan 500–750 km uzakta o mevsimde güzel olan bir rota önerisi (**Başka öner** ile değişir) ve çıkış noktandaki hava durumu var. Kayıtlı planın yokken öneri ve hava için yaklaşık konumun (1 km kadar yuvarlanmış) uygulamayı açtığında ve ana sayfaya her geldiğinde rota ve hava servislerine gönderilir. Alttaki sekmeler: **Ana sayfa, Planla, Tur, Sürüş, Geçmiş, Hava**.

- **Yer değiştirince** öneri ve hava yeni yerine göre yenilenir. Aynı yerdeysen öneri değişmez, yalnızca hava yenilenir.
- **İnternet yokken** son alınan tahmin ekranda kalır ve saate göre ilerler. Tahminin süresi dolunca "Canlı tahmin için bağlantı gerekli" yazar. Bağlantı gelince öneri ve hava kendiliğinden yenilenir.

<img src="docs/rehber/04-ana-sayfa.jpg" width="240" alt="Ana sayfa">

## 3. Yolculuk planla

Uzun bir yolculuğu önceden planlamak için **Planla** sekmesini kullan.

1. **Yolunu çiz:** Başlangıç ve varış seç. İl, ilçe, işletme, adres veya tarihî ve önemli yerleri arayabilirsin. En fazla 3 durak ekleyebilirsin.
2. **Geçiş tercihi** (ücretli / ücretsiz) ve **yol tercihi** (en kısa, en hızlı, manzaralı) seç.
3. **Güzergâhı hesapla**ya dokun. Geçiş süreleri Türkiye hız sınırlarına göre ya da senin gireceğin ortalama hıza göre hesaplanır. **Hareket zamanı**nı da buradan ayarlarsın.
4. **Ritmini belirle:** Saatlik mola ve 4 saatlik uzun mola sürelerini yaz.
5. **Konaklamadan sonra** ne zaman yola çıkacağını seç:
   - **Sabah çıkış · gün doğumundan sonra:** Gece konakladığın yerden hava aydınlanınca çıkarsın.
   - **Belirli süre:** Konaklamanın kaç saat süreceğini sen yazarsın.
6. **Konaklama uyarısı:** Günde kaç saat sürdükten sonra konaklamak istediğini yaz. Güzergâhta konaklama yerleri buna göre önerilir; istersen **Konaklama yerini değiştir** ile başka bir yer seçebilirsin.
7. **Yolculuk özeti** haritada güzergâhı, toplam süreyi, molaları ve tahmini varışı gösterir. **Planı kaydet**e dokun. Kaydettiğin planlar Sürüş sekmesinde listelenir.

<p>
<img src="docs/rehber/05-planla.jpg" width="240" alt="Başlangıç ve varış seçimi">
<img src="docs/rehber/06-molalar.jpg" width="240" alt="Mola ve konaklama ayarları">
<img src="docs/rehber/07-plan-ozet.jpg" width="240" alt="Yolculuk özeti ve harita">
</p>

## 4. Tur planla

Bulunduğun yerden çıkıp aynı yere dönen bir tur için **Tur** sekmesini aç.

1. Tur türünü seç: **Kısa** (1–3 sa), **Orta** (2–5 sa), **Uzun** (4–6 sa) veya **Keşif** (yakındaki tarihî ve manzaralı yerleri kendisi seçer).
2. **Konumumu kullan**a dokun, sonra **Tur oluştur**.
3. Önerilen turlardan birini seç. Haritada gidiş ve dönüş farklı yollardan çizilir. Beğenmezsen **Başka tur öner**.
4. **Yolculuk taslağına al** ile turu plana aktar.

<img src="docs/rehber/08-tur.jpg" width="240" alt="Tur önerileri">

## 5. Sürüşe başla

**Sürüş** sekmesinde üç yol var:

- **Nereye gidiyoruz?** Plan yapmadan bir yer yaz; navigasyon bulunduğun yerden başlar. Arama kutusu il ve ilçelerin yanında akaryakıt, otel, restoran gibi işletmeleri ve sokak adreslerini de bulur. Yakınındaki yerler önce gelir.
- **Rotasız sürüşe başla:** Rota seçmeden sür. Gittiğin yol, molalar, duruşlar, hız ve yatış yine kaydedilir. **Ayrıntılar** ekranında bulunduğun yerin şimdiki ve sonraki saatlerdeki havasını görürsün; internet zayıfsa son tahmin kalır, ne zaman alındığı altında yazar.
- **Planlı sürüşe başla:** Kaydettiğin planlar (eski ve ileri tarihli) burada listelenir. Seçtiğin plan, bulunduğun konumdan ve şimdiki saatten başlar. Başlamadan önce mola ve konaklama planın sorulur. Planı silmek için çöp kutusuna dokun; yeni plan için **Yeni plan yap**.

<p>
<img src="docs/rehber/09-surus.jpg" width="240" alt="Sürüş sekmesi">
<img src="docs/rehber/10-nereye-ara.jpg" width="240" alt="Nereye araması">
</p>

**300 km'den uzun yollar:** Nereye ile uzun bir yer seçtiğinde ya da planlı sürüşe başlarken, yola çıkmadan önce şunları seçersin:

- **Mola planı:** Saatte 10, 15 veya 20 dakika.
- **Günlük sürüş sınırı:** 6, 8 veya 10 saat.
- **Konaklamadan sonra:** Sabah çıkış veya belirli süre.

Altında hangi saatte, kaçıncı kilometrede mola ve konaklama vereceğin listelenir. Sürüş gece yarısını geçecekse konaklama, gece yarısından sonraki ilk molaya konur; sabaha kadar sürüş planlanmaz. Daha ayrıntılı düzenlemek için **Planla sekmesinde ayrıntılı düzenle**, hazırsan **Navigasyonu başlat**.

<p>
<img src="docs/rehber/11-nereye-uzun.jpg" width="240" alt="Uzun yol özeti">
<img src="docs/rehber/12-nereye-plan.jpg" width="240" alt="Mola ve konaklama listesi">
</p>

## 6. Sürüş ekranı

- **Üstte** bir sonraki dönüş: mesafe ve sokak adı. Sesli yol tarifi de verilir.
- **Harita** tam ekrandır. Gece olunca kendiliğinden koyu renge geçer.
- **Sağ üstte** iki düğme: sesli uyarıları aç/kapat ve **konumuma ortala** (haritayı kaydırdıysan seni tekrar ortaya alır).
- **Altta** büyük düğmeler (eldivenle basılabilir): **Mola**, **Ayrıntılar**, **İptal**.
- **En altta** hız sınırı tabelası, anlık hız, yatış açısı, kalan kilometre ve varış saati. Hız sınırı tabelası sınırın altındayken beyaz, sınıra yaklaşınca sarı, sınırı aşınca kırmızıdır. Yol tabelası haritada yoksa sınır yol türünden tahmin edilir ve altında "tahmini" yazar.
- Yolda hız kamerası, akaryakıt, tuvalet ve servis yaklaştığında haritanın sol üstünde gösterilir.

**Ayrıntılar** ekranında toplam sürüş süresi, mola durumu, rotanın önündeki hava ve uyarılar, süre dağılımı ve **Harici haritada aç** (Google, Yandex, Apple) var. Haritaya dönmek için **Haritaya dön**.

<p>
<img src="docs/rehber/13-surus-haritasi.jpg" width="240" alt="Sürüş ekranı">
<img src="docs/rehber/17-ayrintilar.jpg" width="240" alt="Ayrıntılar ekranı">
</p>

## 7. Mola, yakıt, konaklama

**Mola**ya dokununca neden durduğunu sorar:

- **Dinlenme molası:** Sürüş sayacı durur, planlı mola süren geri sayılır. Mola yerin konumuyla kaydedilir.
- **Yakıt:** Yakıt duruşu dinlenme molası sayılmaz; mola hakkın korunur.
- **Konaklama:** Günün sürüşünü bitirip dinlenirsin. Hazır olduğunda konaklamayı bitirip devam edersin.

Molada iken **Devam et** ile sürüşe dönersin.

**Trafik:** Mola seçmeden durursan ve telefon bir dakikadan uzun hareketsiz kalırsa bu süre kendiliğinden **trafik beklemesi** olarak sayılır; sürüş süresine eklenmez, toplam sürede görünür. Tekrar hareket edince sürüş sayacı kaldığı yerden devam eder.

<p>
<img src="docs/rehber/14-mola-secimi.jpg" width="240" alt="Mola türü seçimi">
<img src="docs/rehber/15-dinlenme.jpg" width="240" alt="Dinlenme molası başlatma">
<img src="docs/rehber/16-molada.jpg" width="240" alt="Moladayken sürüş ekranı">
</p>

## 8. Sürüşü bitir

**İptal**e dokununca sorar:

- **Bitir ve geçmişe kaydet:** Sürüş, yolun ve istatistiklerinle Geçmiş'e kaydedilir.
- **Kaydetmeden iptal et:** Hiçbir şey kaydedilmez.
- **Sürüşe dön:** Vazgeçersin.

Uygulamayı son uygulamalar listesinden kaydırarak kapatırsan GPS, kaza algılama ve otomatik acil SMS de durur; arka planda hiçbiri çalışmaz. Sürüş sırasında uygulamayı kapatma, alta al: alta alınca hepsi çalışmaya devam eder.

<img src="docs/rehber/18-bitir.jpg" width="240" alt="Sürüşü bitirme penceresi">

## 9. Geçmiş ve sürüş hikâyesi

**Geçmiş** sekmesinde biten yolculukların durur. Bir kaydı açınca:

- Haritada güzergâh, sürüş ve mola süreleri, mesafe, hız ve diğer bilgiler.
- **Paylaş:** Rotayı paylaş ya da yol izini GPX olarak dışa aktar.
- **Hikâye kartı:** Sürüşte kaydedilen GPS izini harita üzerinde gösteren, sosyal medyada paylaşılacak dikey bir kart. Kartta sürüş süresi, toplam süre, en uzun kesintisiz sürüş, mesafe, ortalama ve en yüksek hız, sağa ve sola en fazla yatış, molalar, gece sürüşü, en yüksek rakım, tırmanış ve sıcaklık yer alır. Paylaşmadan önce haritanın tamamen yüklenmesini bekle.
- **Sil:** Kaydı siler.

Rakım ve sıcaklık sürüşten sonra GPS izinden bulunur; kaydı internet varken bir kez açman yeterli. Kayıtlar yalnızca telefonda tutulur.

<p>
<img src="docs/rehber/19-gecmis.jpg" width="240" alt="Yolculuk geçmişi">
<img src="docs/rehber/20-hikaye-karti.jpg" width="240" alt="Sürüş hikâyesi kartı">
</p>

## 10. Güvenlik ve yatış açısı

Sürüş sekmesinin altındaki **Güvenlik ve yatış açısı** kartında:

1. **Telefon nerede duruyor?** Gidonda dik ya da depo üstünde yatay.
2. Motor dikken ve telefon tutucudayken **Kalibre et**. Telefonun yerini değiştirirsen yeniden kalibre et.
3. **Kaza algılama açık** kutusu işaretliyse, darbe veya devrilmeden sonra motor durur ve yan yatmış kalırsa alarm çalar. **İyiyim, iptal** demezsen acil kişilerine SMS gider.
4. **Acil kişiler** alanına numaraları virgülle ayırarak yaz. İstersen kendi mesajını yaz; boş bırakırsan hazır mesaj gider. Mesajın sonuna konum bağlantın her zaman eklenir. **Acil kişileri ve mesajı kaydet**e dokun; SMS izni burada istenir.
5. **Kaza uyarısını dene** ile alarmı deneyebilirsin; denemede SMS gönderilmez.
6. **Deneme SMS’i gönder** acil kişilerine gerçek bir SMS gönderir: “Yol Arkadaşı DENEME mesajı: Kaza yok, her şey yolunda.” diye başlar ve konum bağlantını içerir. Göndermeden önce onay ister; operatörün ücret alabilir. Sonuçta kaç kişiye gittiğini görürsün. Gidemeyen olursa numarayı ve hattının SMS gönderebildiğini kontrol et.

<img src="docs/rehber/21-guvenlik.jpg" width="240" alt="Güvenlik ve yatış açısı kartı">

## 11. Yolun havası

**Hava** sekmesi kayıtlı planının güzergâhı üzerindeki noktaların hava tahminini, oradan geçeceğin saate göre gösterir. Nokta sıklığını (her 10 veya 35 km) ve tahmin zamanını (şimdiki koşullar veya planlanan geçiş saati) seçebilirsin. Buzlanma, yağış, kuvvetli rüzgâr gibi riskler **Güzergâh uyarıları** başlığında toplanır.

<img src="docs/rehber/22-hava.jpg" width="240" alt="Güzergâh hava tahmini">

## 12. İpuçları

- İlk kullanımdan önce Sürüş sekmesindeki **Demoyu dene** ile yola çıkmadan bir deneme sürüşü yapabilirsin. Demo kayıtlı planınla, yoksa ana sayfada sana önerilen rotayla başlar.
- Arama kutusunda il ve ilçe adını birlikte yazarak sonuçları daraltabilirsin.
- Sürüş sırasında uygulamayı kapatmak yerine ekranı kilitleyebilirsin; mola uyarıları ve kaza algılama çalışmaya devam eder.
- Hız sınırı, yol tabelası haritada yoksa yol türünden tahmin edilir (motosiklet: yerleşim içi 50, şehirlerarası 80, bölünmüş yol 90, otoyol 100 km/sa). Her zaman yoldaki levhalara uy.

Harita © OpenStreetMap katkıcıları · Yol tarifi: Valhalla · Yer arama: Photon · Hava: Open-Meteo / ECMWF
