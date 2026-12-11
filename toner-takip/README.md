# Brother Toner Takip

Ağdaki Brother yazıcıları (HL-L2375DW ve SNMP destekleyen diğer modeller) tek ekrandan izleyen
Windows masaüstü uygulaması.

Ne yapar:

- Birden fazla yazıcıyı IP adresiyle ekleyip tek panelde toplar
- Toner ve dram seviyesini, toplam sayfa sayacını ve cihaz durumunu düzenli aralıklarla okur
- **Toner değişimlerini kendisi yakalar** ve her toner için *kaç sayfa basıldığını* ve *hangi tarihte
  değiştiğini* kaydeder
- Yazıcının kendi bildirdiği **"toner azaldı" / "toner bitti"** durumlarını tarihleriyle kaydeder
- Toner başına ortalama baskıyı, aylık sayfa kullanımını ve **tahmini toner bitiş tarihini** gösterir
- Panelde "Yapılacaklar" listesi: hangi cihazın toneri bitti, hangisi kaç gün sonra bitecek
- Tüm geçmişi Excel'de açılabilen CSV olarak dışarı aktarır

Veriler yazıcıdan **SNMP** ile okunur (varsayılan topluluk adı `public`, port 161). SNMP bir değeri
vermezse uygulama aynı bilgiyi **yazıcının web arayüzünden** okur (Bakım Bilgileri sayfasındaki
"Page Counter", "Toner Replace Count", "Drum Remaining Life" gibi satırlar; Türkçe arayüz de
desteklenir). Her kartta değerin nereden geldiği "Veri kaynağı" satırında yazar.

## Tahmini bitiş tarihi

Son 30 günün sayaç farkından günlük ortalama baskı hesaplanır; toner yüzdesi (ya da yüzde yoksa
o cihazda gözlenen ortalama toner ömrü) ile birleştirilip tahmini bitiş tarihi çıkarılır. Tahminin
neye dayandığı ve güven düzeyi, kartta ilgili satırın üzerine gelince görünür. Veri yetersizse
uydurma bir tarih üretilmez, "veri birikiyor" yazar.

## Kurulum (hazır EXE)

1. GitHub'da **Actions** sekmesini açın
2. **Toner Takip EXE Derle** iş akışını çalıştırın (Run workflow)
3. Biten çalışmanın altındaki **brother-toner-takip-setup** dosyasını indirin, zipten çıkarıp
   kurulumu çalıştırın

## İlk kullanım

1. **Cihazlar** sekmesinde yazıcının IP adresini yazın, *Bağlantıyı dene* ile doğrulayın, *Ekle* deyin
   (ya da *Ağı tara* ile 192.168.1.x gibi bir ağı tarayıp bulunanları tek tıkla ekleyin)
2. Toner değiştirdiğinizde panelde **Toner değiştirdim** düğmesine basın. Uygulama o anki sayacı
   başlangıç kabul eder; sonraki değişimde "bu tonerde kaç sayfa basıldı" değeri **kesin** olur.
3. Uygulama açıkken (ya da sistem tepsisinde çalışırken) yapılan değişimleri kendisi de yakalar:
   toner yüzdesi birden yükseldiğinde ya da yazıcının toner değişim sayacı arttığında kayıt açar.

> İlk tonerin takıldığı an kayıtlı olmadığı için ilk değişim satırı **"en az"** etiketiyle gösterilir:
> gerçek değer en az o kadardır. Sonraki tüm değişimler kesindir.

## Yazıcı tarafında gerekenler

- Yazıcının web arayüzünde (http://yazıcı-ip/) **Network → Protocol → SNMP** açık olmalı
- SNMP v1/v2c "public" okuma izni açık olmalı (Brother'da varsayılan olarak açıktır)
- Yazıcıya sabit IP ya da DHCP rezervasyonu verin; IP değişirse cihaz erişilemez görünür

## Toner yüzdesi "bilinmiyor" görünüyorsa

Bazı Brother firmware'leri toner seviyesini standart SNMP tablosunda yüzde olarak bildirmez.
Bu durumda:

1. **Teşhis** sekmesinde yazıcının IP'sini girip *SNMP tara* deyin
2. Açılan **Brother sayaç bloğu** listesinde, yazıcının web arayüzündeki "Toner Replace Count"
   (toner değişim sayısı) değerine eşit olan satırı bulun
3. O satırda *Toner değişim sayacı olarak eşle* deyin

Bundan sonra toner değişimleri yüzdeye bakılmadan, yazıcının kendi sayacından birebir yakalanır.
Seviye bilinmese bile toplam sayfa sayacı ve "Toner değiştirdim" kaydı ile tonerde basılan sayfa
hesabı doğru çalışır.

## Veriler nerede

`%APPDATA%\Brother Toner Takip\veri\` klasöründe iki dosya:

- `ayarlar.json` — cihaz listesi ve ayarlar
- `gecmis.json` — ölçümler ve toner değişim geçmişi

Ayarlar sekmesindeki *Veri klasörünü aç* düğmesi bu klasörü açar. Yedeklemek için bu iki dosyayı
kopyalamanız yeterlidir.

## Komut satırından tek cihaz incelemek

```bash
node tools/probe.js 192.168.1.50
```

Cihazın tüm SNMP ağacını ve web arayüzü bilgilerini `probe-192.168.1.50.txt` dosyasına yazar.

## Geliştirme

```bash
npm install
npm start      # uygulamayı çalıştır
npm test       # testler (sahte SNMP yazıcısına karşı uçtan uca)
npm run dist   # Windows kurulum dosyası (yalnızca Windows'ta)
```
