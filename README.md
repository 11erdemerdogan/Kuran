# Kur'ân-ı Kerîm — Mushaf, Suat Yıldırım Meali ve Ok Takipli Tilavet

Saf **HTML, CSS ve JavaScript (ES Modules)** ile geliştirilmiş, tamamen ücretsiz ve GitHub Pages uyumlu Kur'ân-ı Kerîm okuma ve tilavet sitesi.

## Özellikler

- **Gerçek Kur'ân-ı Kerîm Sayfa Düzeni (604 Sayfa Medine Mushafı — Varsayılan):**
  - Açılışta doğrudan klasik Mushaf sayfa çerçevesi, sure başlık kartuşları, Besmele ve Arapça ayet durakları (`﴿١﴾`) ile 1–604 sayfa düzeni
  - Tek tıkla özelleştirilebilir 4 farklı görünüm: **Mushaf Sayfası**, **Mushaf + Meal**, **Ayet Ayet Liste** ve **Sadece Arapça**
  - Ayarlanabilir metin hizalama (iki yana yaslı / sağa yaslı / ortalı), Mushaf satır çizgileri, satır aralığı, yazı boyutu ve 3 tema (**Gündüz**, **Klasik Mushaf / Sepya**, **Gece**)
- **Varsayılan Meal: Prof. Dr. Suat Yıldırım (`tr.yildirim`):**
  - İsteğe bağlı olarak Diyanet İşleri, Diyanet Vakfı, Elmalılı Hamdi Yazır, Süleyman Ateş, Ali Bulaç, Yaşar Nuri Öztürk ve Abdulbaki Gölpınarlı meallerine geçilebilir
  - Açılıp kapatılabilir Türkçe okunuş (transliterasyon)
- **Ok Takibi (Mukabele İşaretçisi):**
  - Tilavet oynarken kelimeler üzerinde sağdan sola doğru ilerleyen hareketli ok işaretçisi
  - Kırmızı, Altın veya Zümrüt ok rengi seçeneği; duraklatıldığında manuel okuma işareti olarak tıklanan kelimeye yerleştirilebilir
- **Kurra Hafız Mehmet Çevik Hoca ve Dünyaca Ünlü Kariler:**
  - **Kurra Hafız Mehmet Çevik Hoca (Merhum — Süleymaniye Camii İmam-Hatibi):** 30 Cüz Hatim çaları (cüz bazlı yerleşik oynatıcı + Akra Media 30 Cüz arşivi + bilgisayardan doğrudan MP3 bağlama / `audio/mehmet-cevik/` klasör desteği)
  - Ayet ayet takip destekli 13 ek kari: Mişari Raşid el-Afasi, Abdulbasit Abdussamed (Murattal & Mücevved), Mahmud Halil el-Husari (Murattal & Mücevved), Muhammed Sıddık el-Minşavi, Mahir el-Muaykili, Abdurrahman es-Sudeys, Suud eş-Şureym, Yasser el-Dosari, Ali el-Huzeyfi, Ebu Bekir eş-Şatri ve Türkçe Sesli Meal (Diyanet Vakfı)

## Çalıştırma

```bash
python3 -m http.server 8080
```

## GitHub Pages ile Ücretsiz Yayınlama

1. Değişiklikleri `main` dalına gönderin (`git push`).
2. GitHub depo ayarlarından **Settings → Pages** bölümünü açın.
3. **Source** olarak `Deploy from a branch`, dal olarak `main` ve klasör olarak `/ (root)` seçip kaydedin.
