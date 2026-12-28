/**
 * Kur'ân-ı Kerîm static metadata:
 * - All 114 Surahs (Turkish names, meanings, Arabic names, ayah counts, Mekki/Medeni, start page & juz)
 * - All 30 Juz starting points & pages
 * - Turkish translations (Default: Suat Yıldırım - tr.yildirim)
 * - 14 curated reciters including Merhum Kurra Hafız Mehmet Çevik Hoca
 * - Offline fallback data for Page 1 / Surah Al-Fatiha (Suat Yıldırım meal)
 */

export const SURAHS = [
  { number: 1, tr: 'Fâtiha', meaning: 'Açılış', ar: 'الفاتحة', ayahs: 7, revelation: 'Mekkî', page: 1, juz: 1 },
  { number: 2, tr: 'Bakara', meaning: 'İnek', ar: 'البقرة', ayahs: 286, revelation: 'Medenî', page: 2, juz: 1 },
  { number: 3, tr: 'Âl-i İmrân', meaning: 'İmrân Ailesi', ar: 'آل عمران', ayahs: 200, revelation: 'Medenî', page: 50, juz: 3 },
  { number: 4, tr: 'Nisâ', meaning: 'Kadınlar', ar: 'النساء', ayahs: 176, revelation: 'Medenî', page: 77, juz: 4 },
  { number: 5, tr: 'Mâide', meaning: 'Sofra', ar: 'المائدة', ayahs: 120, revelation: 'Medenî', page: 106, juz: 6 },
  { number: 6, tr: 'En\'âm', meaning: 'Davarlar', ar: 'الأنعام', ayahs: 165, revelation: 'Mekkî', page: 128, juz: 7 },
  { number: 7, tr: 'A\'râf', meaning: 'Surlar', ar: 'الأعراف', ayahs: 206, revelation: 'Mekkî', page: 151, juz: 8 },
  { number: 8, tr: 'Enfâl', meaning: 'Ganimetler', ar: 'الأنفال', ayahs: 75, revelation: 'Medenî', page: 177, juz: 9 },
  { number: 9, tr: 'Tevbe', meaning: 'Tövbe', ar: 'التوبة', ayahs: 129, revelation: 'Medenî', page: 187, juz: 10 },
  { number: 10, tr: 'Yûnus', meaning: 'Hz. Yûnus', ar: 'يونس', ayahs: 109, revelation: 'Mekkî', page: 208, juz: 11 },
  { number: 11, tr: 'Hûd', meaning: 'Hz. Hûd', ar: 'هود', ayahs: 123, revelation: 'Mekkî', page: 221, juz: 11 },
  { number: 12, tr: 'Yûsuf', meaning: 'Hz. Yûsuf', ar: 'يوسف', ayahs: 111, revelation: 'Mekkî', page: 235, juz: 12 },
  { number: 13, tr: 'Ra\'d', meaning: 'Gök Gürültüsü', ar: 'الرعد', ayahs: 43, revelation: 'Medenî', page: 249, juz: 13 },
  { number: 14, tr: 'İbrâhîm', meaning: 'Hz. İbrâhim', ar: 'ابراهيم', ayahs: 52, revelation: 'Mekkî', page: 255, juz: 13 },
  { number: 15, tr: 'Hicr', meaning: 'Hicr Vadisi', ar: 'الحجر', ayahs: 99, revelation: 'Mekkî', page: 262, juz: 14 },
  { number: 16, tr: 'Nahl', meaning: 'Bal Arısı', ar: 'النحل', ayahs: 128, revelation: 'Mekkî', page: 267, juz: 14 },
  { number: 17, tr: 'İsrâ', meaning: 'Gece Yürüyüşü', ar: 'الإسراء', ayahs: 111, revelation: 'Mekkî', page: 282, juz: 15 },
  { number: 18, tr: 'Kehf', meaning: 'Mağara', ar: 'الكهف', ayahs: 110, revelation: 'Mekkî', page: 293, juz: 15 },
  { number: 19, tr: 'Meryem', meaning: 'Hz. Meryem', ar: 'مريم', ayahs: 98, revelation: 'Mekkî', page: 305, juz: 16 },
  { number: 20, tr: 'Tâhâ', meaning: 'Tâ-Hâ', ar: 'طه', ayahs: 135, revelation: 'Mekkî', page: 312, juz: 16 },
  { number: 21, tr: 'Enbiyâ', meaning: 'Peygamberler', ar: 'الأنبياء', ayahs: 112, revelation: 'Mekkî', page: 322, juz: 17 },
  { number: 22, tr: 'Hac', meaning: 'Hac İbadeti', ar: 'الحج', ayahs: 78, revelation: 'Medenî', page: 332, juz: 17 },
  { number: 23, tr: 'Mü\'minûn', meaning: 'Müminler', ar: 'المؤمنون', ayahs: 118, revelation: 'Mekkî', page: 342, juz: 18 },
  { number: 24, tr: 'Nûr', meaning: 'Işık', ar: 'النور', ayahs: 64, revelation: 'Medenî', page: 350, juz: 18 },
  { number: 25, tr: 'Furkân', meaning: 'Hak ile Batılı Ayıran', ar: 'الفرقان', ayahs: 77, revelation: 'Mekkî', page: 359, juz: 18 },
  { number: 26, tr: 'Şuarâ', meaning: 'Şairler', ar: 'الشعراء', ayahs: 227, revelation: 'Mekkî', page: 367, juz: 19 },
  { number: 27, tr: 'Neml', meaning: 'Karınca', ar: 'النمل', ayahs: 93, revelation: 'Mekkî', page: 377, juz: 19 },
  { number: 28, tr: 'Kasas', meaning: 'Kıssalar', ar: 'القصص', ayahs: 88, revelation: 'Mekkî', page: 385, juz: 20 },
  { number: 29, tr: 'Ankebût', meaning: 'Örümcek', ar: 'العنكبوت', ayahs: 69, revelation: 'Mekkî', page: 396, juz: 20 },
  { number: 30, tr: 'Rûm', meaning: 'Romalılar', ar: 'الروم', ayahs: 60, revelation: 'Mekkî', page: 404, juz: 21 },
  { number: 31, tr: 'Lokmân', meaning: 'Hz. Lokmân', ar: 'لقمان', ayahs: 34, revelation: 'Mekkî', page: 411, juz: 21 },
  { number: 32, tr: 'Secde', meaning: 'Secde', ar: 'السجدة', ayahs: 30, revelation: 'Mekkî', page: 415, juz: 21 },
  { number: 33, tr: 'Ahzâb', meaning: 'Gruplar', ar: 'الأحزاب', ayahs: 73, revelation: 'Medenî', page: 418, juz: 21 },
  { number: 34, tr: 'Sebe\'', meaning: 'Sebe Kavmi', ar: 'سبإ', ayahs: 54, revelation: 'Mekkî', page: 428, juz: 22 },
  { number: 35, tr: 'Fâtır', meaning: 'Yaratan', ar: 'فاطر', ayahs: 45, revelation: 'Mekkî', page: 434, juz: 22 },
  { number: 36, tr: 'Yâsîn', meaning: 'Yâ-Sîn', ar: 'يس', ayahs: 83, revelation: 'Mekkî', page: 440, juz: 22 },
  { number: 37, tr: 'Sâffât', meaning: 'Saf Tutanlar', ar: 'الصافات', ayahs: 182, revelation: 'Mekkî', page: 446, juz: 23 },
  { number: 38, tr: 'Sâd', meaning: 'Sâd Harfi', ar: 'ص', ayahs: 88, revelation: 'Mekkî', page: 453, juz: 23 },
  { number: 39, tr: 'Zümer', meaning: 'Topluluklar', ar: 'الزمر', ayahs: 75, revelation: 'Mekkî', page: 458, juz: 23 },
  { number: 40, tr: 'Mü\'min (Gâfir)', meaning: 'Bağışlayan', ar: 'غافر', ayahs: 85, revelation: 'Mekkî', page: 467, juz: 24 },
  { number: 41, tr: 'Fussilet', meaning: 'Ayrıntılı Açıklanan', ar: 'فصلت', ayahs: 54, revelation: 'Mekkî', page: 477, juz: 24 },
  { number: 42, tr: 'Şûrâ', meaning: 'Danışma', ar: 'الشورى', ayahs: 53, revelation: 'Mekkî', page: 483, juz: 25 },
  { number: 43, tr: 'Zuhruf', meaning: 'Altın Süsler', ar: 'الزخرف', ayahs: 89, revelation: 'Mekkî', page: 489, juz: 25 },
  { number: 44, tr: 'Duhân', meaning: 'Duman', ar: 'الدخان', ayahs: 59, revelation: 'Mekkî', page: 496, juz: 25 },
  { number: 45, tr: 'Câsiye', meaning: 'Diz Çöken', ar: 'الجاثية', ayahs: 37, revelation: 'Mekkî', page: 499, juz: 25 },
  { number: 46, tr: 'Ahkâf', meaning: 'Kum Tepeleri', ar: 'الأحقاف', ayahs: 35, revelation: 'Mekkî', page: 502, juz: 26 },
  { number: 47, tr: 'Muhammed', meaning: 'Hz. Muhammed (s.a.v.)', ar: 'محمد', ayahs: 38, revelation: 'Medenî', page: 507, juz: 26 },
  { number: 48, tr: 'Fetih', meaning: 'Fetih', ar: 'الفتح', ayahs: 29, revelation: 'Medenî', page: 511, juz: 26 },
  { number: 49, tr: 'Hucurât', meaning: 'Odalar', ar: 'الحجرات', ayahs: 18, revelation: 'Medenî', page: 515, juz: 26 },
  { number: 50, tr: 'Kâf', meaning: 'Kâf Harfi', ar: 'ق', ayahs: 45, revelation: 'Mekkî', page: 518, juz: 26 },
  { number: 51, tr: 'Zâriyât', meaning: 'Savuran Rüzgârlar', ar: 'الذاريات', ayahs: 60, revelation: 'Mekkî', page: 520, juz: 26 },
  { number: 52, tr: 'Tûr', meaning: 'Tûr Dağı', ar: 'الطور', ayahs: 49, revelation: 'Mekkî', page: 523, juz: 27 },
  { number: 53, tr: 'Necm', meaning: 'Yıldız', ar: 'النجم', ayahs: 62, revelation: 'Mekkî', page: 526, juz: 27 },
  { number: 54, tr: 'Kamer', meaning: 'Ay', ar: 'القمر', ayahs: 55, revelation: 'Mekkî', page: 528, juz: 27 },
  { number: 55, tr: 'Rahmân', meaning: 'Çok Merhametli', ar: 'الرحمن', ayahs: 78, revelation: 'Medenî', page: 531, juz: 27 },
  { number: 56, tr: 'Vâkıa', meaning: 'Kıyamet Olayı', ar: 'الواقعة', ayahs: 96, revelation: 'Mekkî', page: 534, juz: 27 },
  { number: 57, tr: 'Hadîd', meaning: 'Demir', ar: 'الحديد', ayahs: 29, revelation: 'Medenî', page: 537, juz: 27 },
  { number: 58, tr: 'Mücâdele', meaning: 'Tartışma', ar: 'المجادلة', ayahs: 22, revelation: 'Medenî', page: 542, juz: 28 },
  { number: 59, tr: 'Haşr', meaning: 'Toplanma', ar: 'الحشر', ayahs: 24, revelation: 'Medenî', page: 545, juz: 28 },
  { number: 60, tr: 'Mümtehine', meaning: 'İmtihan Edilen', ar: 'الممتحنة', ayahs: 13, revelation: 'Medenî', page: 549, juz: 28 },
  { number: 61, tr: 'Saf', meaning: 'Sıra', ar: 'الصف', ayahs: 14, revelation: 'Medenî', page: 551, juz: 28 },
  { number: 62, tr: 'Cuma', meaning: 'Cuma Günü', ar: 'الجمعة', ayahs: 11, revelation: 'Medenî', page: 553, juz: 28 },
  { number: 63, tr: 'Münâfikûn', meaning: 'Münafıklar', ar: 'المنافقون', ayahs: 11, revelation: 'Medenî', page: 554, juz: 28 },
  { number: 64, tr: 'Tegâbün', meaning: 'Aldanma Günü', ar: 'التغابن', ayahs: 18, revelation: 'Medenî', page: 556, juz: 28 },
  { number: 65, tr: 'Talâk', meaning: 'Boşanma', ar: 'الطلاق', ayahs: 12, revelation: 'Medenî', page: 558, juz: 28 },
  { number: 66, tr: 'Tahrîm', meaning: 'Haram Kılma', ar: 'التحريم', ayahs: 12, revelation: 'Medenî', page: 560, juz: 28 },
  { number: 67, tr: 'Mülk', meaning: 'Hükümranlık', ar: 'الملك', ayahs: 30, revelation: 'Mekkî', page: 562, juz: 29 },
  { number: 68, tr: 'Kalem', meaning: 'Kalem', ar: 'القلم', ayahs: 52, revelation: 'Mekkî', page: 564, juz: 29 },
  { number: 69, tr: 'Hâkka', meaning: 'Gerçekleşecek Kıyamet', ar: 'الحاقة', ayahs: 52, revelation: 'Mekkî', page: 566, juz: 29 },
  { number: 70, tr: 'Meâric', meaning: 'Yükselme Dereceleri', ar: 'المعارج', ayahs: 44, revelation: 'Mekkî', page: 568, juz: 29 },
  { number: 71, tr: 'Nûh', meaning: 'Hz. Nûh', ar: 'نوح', ayahs: 28, revelation: 'Mekkî', page: 570, juz: 29 },
  { number: 72, tr: 'Cin', meaning: 'Cinler', ar: 'الجن', ayahs: 28, revelation: 'Mekkî', page: 572, juz: 29 },
  { number: 73, tr: 'Müzzemmil', meaning: 'Örtünüp Bürünen', ar: 'المزمل', ayahs: 20, revelation: 'Mekkî', page: 574, juz: 29 },
  { number: 74, tr: 'Müddessir', meaning: 'Bürünüp Sarınan', ar: 'المدثر', ayahs: 56, revelation: 'Mekkî', page: 575, juz: 29 },
  { number: 75, tr: 'Kıyâmet', meaning: 'Kıyamet', ar: 'القيامة', ayahs: 40, revelation: 'Mekkî', page: 577, juz: 29 },
  { number: 76, tr: 'İnsân', meaning: 'İnsan', ar: 'الانسان', ayahs: 31, revelation: 'Medenî', page: 578, juz: 29 },
  { number: 77, tr: 'Mürselât', meaning: 'Gönderilenler', ar: 'المرسلات', ayahs: 50, revelation: 'Mekkî', page: 580, juz: 29 },
  { number: 78, tr: 'Nebe\'', meaning: 'Büyük Haber', ar: 'النبإ', ayahs: 40, revelation: 'Mekkî', page: 582, juz: 30 },
  { number: 79, tr: 'Nâziât', meaning: 'Söküp Çıkaranlar', ar: 'النازعات', ayahs: 46, revelation: 'Mekkî', page: 583, juz: 30 },
  { number: 80, tr: 'Abese', meaning: 'Yüzünü Ekşitti', ar: 'عبس', ayahs: 42, revelation: 'Mekkî', page: 585, juz: 30 },
  { number: 81, tr: 'Tekvîr', meaning: 'Dürülüp Bükülme', ar: 'التكوير', ayahs: 29, revelation: 'Mekkî', page: 586, juz: 30 },
  { number: 82, tr: 'İnfitâr', meaning: 'Yarılma', ar: 'الإنفطار', ayahs: 19, revelation: 'Mekkî', page: 587, juz: 30 },
  { number: 83, tr: 'Mutaffifîn', meaning: 'Ölçüde Hile Yapanlar', ar: 'المطففين', ayahs: 36, revelation: 'Mekkî', page: 587, juz: 30 },
  { number: 84, tr: 'İnşikâk', meaning: 'Çatlayıp Yarılma', ar: 'الإنشقاق', ayahs: 25, revelation: 'Mekkî', page: 589, juz: 30 },
  { number: 85, tr: 'Burûc', meaning: 'Burçlar', ar: 'البروج', ayahs: 22, revelation: 'Mekkî', page: 590, juz: 30 },
  { number: 86, tr: 'Târık', meaning: 'Gece Gelen Yıldız', ar: 'الطارق', ayahs: 17, revelation: 'Mekkî', page: 591, juz: 30 },
  { number: 87, tr: 'A\'lâ', meaning: 'En Yüce', ar: 'الأعلى', ayahs: 19, revelation: 'Mekkî', page: 591, juz: 30 },
  { number: 88, tr: 'Gâşiye', meaning: 'Her Şeyi Kaplayan', ar: 'الغاشية', ayahs: 26, revelation: 'Mekkî', page: 592, juz: 30 },
  { number: 89, tr: 'Fecr', meaning: 'Tan Yeri', ar: 'الفجر', ayahs: 30, revelation: 'Mekkî', page: 593, juz: 30 },
  { number: 90, tr: 'Beled', meaning: 'Şehir (Mekke)', ar: 'البلد', ayahs: 20, revelation: 'Mekkî', page: 594, juz: 30 },
  { number: 91, tr: 'Şems', meaning: 'Güneş', ar: 'الشمس', ayahs: 15, revelation: 'Mekkî', page: 595, juz: 30 },
  { number: 92, tr: 'Leyl', meaning: 'Gece', ar: 'الليل', ayahs: 21, revelation: 'Mekkî', page: 595, juz: 30 },
  { number: 93, tr: 'Duhâ', meaning: 'Kuşluk Vakti', ar: 'الضحى', ayahs: 11, revelation: 'Mekkî', page: 596, juz: 30 },
  { number: 94, tr: 'İnşirâh', meaning: 'Göğsün Açılması', ar: 'الشرح', ayahs: 8, revelation: 'Mekkî', page: 596, juz: 30 },
  { number: 95, tr: 'Tîn', meaning: 'İncir', ar: 'التين', ayahs: 8, revelation: 'Mekkî', page: 597, juz: 30 },
  { number: 96, tr: 'Alak', meaning: 'Asılıp Tutunan', ar: 'العلق', ayahs: 19, revelation: 'Mekkî', page: 597, juz: 30 },
  { number: 97, tr: 'Kadir', meaning: 'Kadir Gecesi', ar: 'القدر', ayahs: 5, revelation: 'Mekkî', page: 598, juz: 30 },
  { number: 98, tr: 'Beyyine', meaning: 'Apaçık Delil', ar: 'البينة', ayahs: 8, revelation: 'Medenî', page: 598, juz: 30 },
  { number: 99, tr: 'Zilzâl', meaning: 'Deprem', ar: 'الزلزلة', ayahs: 8, revelation: 'Medenî', page: 599, juz: 30 },
  { number: 100, tr: 'Âdiyât', meaning: 'Koşan Atlar', ar: 'العاديات', ayahs: 11, revelation: 'Mekkî', page: 599, juz: 30 },
  { number: 101, tr: 'Kâria', meaning: 'Kapıyı Çalan Kıyamet', ar: 'القارعة', ayahs: 11, revelation: 'Mekkî', page: 600, juz: 30 },
  { number: 102, tr: 'Tekâsür', meaning: 'Çoğaltma Yarışı', ar: 'التكاثر', ayahs: 8, revelation: 'Mekkî', page: 600, juz: 30 },
  { number: 103, tr: 'Asr', meaning: 'İkindi / Zaman', ar: 'العصر', ayahs: 3, revelation: 'Mekkî', page: 601, juz: 30 },
  { number: 104, tr: 'Hümeze', meaning: 'İnsanları Çekiştiren', ar: 'الهمزة', ayahs: 9, revelation: 'Mekkî', page: 601, juz: 30 },
  { number: 105, tr: 'Fîl', meaning: 'Fil', ar: 'الفيل', ayahs: 5, revelation: 'Mekkî', page: 601, juz: 30 },
  { number: 106, tr: 'Kureyş', meaning: 'Kureyş Kabilesi', ar: 'قريش', ayahs: 4, revelation: 'Mekkî', page: 602, juz: 30 },
  { number: 107, tr: 'Mâûn', meaning: 'Yardım', ar: 'الماعون', ayahs: 7, revelation: 'Mekkî', page: 602, juz: 30 },
  { number: 108, tr: 'Kevser', meaning: 'Bol Nimet', ar: 'الكوثر', ayahs: 3, revelation: 'Mekkî', page: 602, juz: 30 },
  { number: 109, tr: 'Kâfirûn', meaning: 'İnkârcılar', ar: 'الكافرون', ayahs: 6, revelation: 'Mekkî', page: 603, juz: 30 },
  { number: 110, tr: 'Nasr', meaning: 'Yardım', ar: 'النصر', ayahs: 3, revelation: 'Medenî', page: 603, juz: 30 },
  { number: 111, tr: 'Tebbet (Mesed)', meaning: 'Hurma Lifi', ar: 'المسد', ayahs: 5, revelation: 'Mekkî', page: 603, juz: 30 },
  { number: 112, tr: 'İhlâs', meaning: 'Samimiyet', ar: 'الإخلاص', ayahs: 4, revelation: 'Mekkî', page: 604, juz: 30 },
  { number: 113, tr: 'Felak', meaning: 'Sabah Aydınlığı', ar: 'الفلق', ayahs: 5, revelation: 'Mekkî', page: 604, juz: 30 },
  { number: 114, tr: 'Nâs', meaning: 'İnsanlar', ar: 'الناس', ayahs: 6, revelation: 'Mekkî', page: 604, juz: 30 }
];

export const JUZ_LIST = [
  { juz: 1, surah: 1, ayah: 1, page: 1, label: 'Fâtiha 1 — Bakara 141' },
  { juz: 2, surah: 2, ayah: 142, page: 22, label: 'Bakara 142 — Bakara 252' },
  { juz: 3, surah: 2, ayah: 253, page: 42, label: 'Bakara 253 — Âl-i İmrân 92' },
  { juz: 4, surah: 3, ayah: 93, page: 62, label: 'Âl-i İmrân 93 — Nisâ 23' },
  { juz: 5, surah: 4, ayah: 24, page: 82, label: 'Nisâ 24 — Nisâ 147' },
  { juz: 6, surah: 4, ayah: 148, page: 102, label: 'Nisâ 148 — Mâide 81' },
  { juz: 7, surah: 5, ayah: 82, page: 121, label: 'Mâide 82 — En\'âm 110' },
  { juz: 8, surah: 6, ayah: 111, page: 142, label: 'En\'âm 111 — A\'râf 87' },
  { juz: 9, surah: 7, ayah: 88, page: 162, label: 'A\'râf 88 — Enfâl 40' },
  { juz: 10, surah: 8, ayah: 41, page: 182, label: 'Enfâl 41 — Tevbe 92' },
  { juz: 11, surah: 9, ayah: 93, page: 201, label: 'Tevbe 93 — Hûd 5' },
  { juz: 12, surah: 11, ayah: 6, page: 222, label: 'Hûd 6 — Yûsuf 52' },
  { juz: 13, surah: 12, ayah: 53, page: 242, label: 'Yûsuf 53 — İbrâhîm 52' },
  { juz: 14, surah: 15, ayah: 1, page: 262, label: 'Hicr 1 — Nahl 128' },
  { juz: 15, surah: 17, ayah: 1, page: 282, label: 'İsrâ 1 — Kehf 74' },
  { juz: 16, surah: 18, ayah: 75, page: 302, label: 'Kehf 75 — Tâhâ 135' },
  { juz: 17, surah: 21, ayah: 1, page: 322, label: 'Enbiyâ 1 — Hac 78' },
  { juz: 18, surah: 23, ayah: 1, page: 342, label: 'Mü\'minûn 1 — Furkân 20' },
  { juz: 19, surah: 25, ayah: 21, page: 362, label: 'Furkân 21 — Neml 55' },
  { juz: 20, surah: 27, ayah: 56, page: 382, label: 'Neml 56 — Ankebût 45' },
  { juz: 21, surah: 29, ayah: 46, page: 402, label: 'Ankebût 46 — Ahzâb 30' },
  { juz: 22, surah: 33, ayah: 31, page: 422, label: 'Ahzâb 31 — Yâsîn 27' },
  { juz: 23, surah: 36, ayah: 28, page: 442, label: 'Yâsîn 28 — Zümer 31' },
  { juz: 24, surah: 39, ayah: 32, page: 462, label: 'Zümer 32 — Fussilet 46' },
  { juz: 25, surah: 41, ayah: 47, page: 482, label: 'Fussilet 47 — Câsiye 37' },
  { juz: 26, surah: 46, ayah: 1, page: 502, label: 'Ahkâf 1 — Zâriyât 30' },
  { juz: 27, surah: 51, ayah: 31, page: 522, label: 'Zâriyât 31 — Hadîd 29' },
  { juz: 28, surah: 58, ayah: 1, page: 542, label: 'Mücâdele 1 — Tahrîm 12' },
  { juz: 29, surah: 67, ayah: 1, page: 562, label: 'Mülk 1 — Mürselât 50' },
  { juz: 30, surah: 78, ayah: 1, page: 582, label: 'Nebe\' 1 — Nâs 6 (Amme Cüzü)' }
];

// Default meal: Prof. Dr. Suat Yıldırım (tr.yildirim)
export const TRANSLATIONS = [
  { id: 'tr.yildirim', name: 'Suat Yıldırım (Varsayılan)' },
  { id: 'tr.diyanet', name: 'Diyanet İşleri Başkanlığı' },
  { id: 'tr.yazir', name: 'Elmalılı Hamdi Yazır' },
  { id: 'en.aliunal', name: 'Ali Ünal (English)' }
];

export const TR_RESTRICTED_TRANSLATIONS = new Set(['tr.yildirim', 'en.aliunal']);
export const TR_DEFAULT_TRANSLATION = 'tr.diyanet';

export function isTranslationRestrictedInTR(id) {
  return TR_RESTRICTED_TRANSLATIONS.has(String(id || ''));
}

export function getAvailableTranslations(isTurkeyRestricted = false) {
  if (!isTurkeyRestricted) return TRANSLATIONS;
  return TRANSLATIONS
    .filter((t) => !TR_RESTRICTED_TRANSLATIONS.has(t.id))
    .map((t) => (t.id === TR_DEFAULT_TRANSLATION ? { ...t, name: `${t.name} (Varsayılan)` } : t));
}

/**
 * Verified YouTube Hatim recordings for Merhum Kurra Hafız Mehmet Çevik Hoca
 * (Süleymaniye Camii İmam-Hatibi, Abdurrahman Gürses Hoca'nın talebesi).
 * Includes individual Juz recordings plus multi-Juz Hatim fallback parts & Akra Media archive.
 */
export const MEHMET_CEVIK_ARCHIVE = {
  akraUrl: 'https://akra.media/Medya/ProgramDetay/678/hatim-mehmet-cevik',
  localFolderHint: 'audio/mehmet-cevik/',
  juzVideos: {
    1: { id: '0Lau4liJcBM', title: '1. Cüz — Kurra Hafız Mehmet Çevik', introSec: 3 },
    2: { id: '46HiPgm0LwI', title: '2. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    3: { id: 'QxSuXiH0Vw8', title: '1–10. Cüz Hatim (3. Cüz) — Mehmet Çevik', juzSpan: [1, 10], introSec: 3 },
    4: { id: 'IOXDriKwQEQ', title: '4. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    5: { id: 'zf5kndFKHlA', title: '5. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    6: { id: '0qORJkka2bA', title: '6. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    7: { id: 'QxSuXiH0Vw8', title: '1–10. Cüz Hatim (7. Cüz) — Mehmet Çevik', juzSpan: [1, 10], introSec: 3 },
    8: { id: '8fDtXh_k8ts', title: '8. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    9: { id: 'iK9mzpxUNOA', title: '9. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    10: { id: 'OynNkXfa08k', title: '10. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    11: { id: '3hZFeleE7mU', title: '11. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    12: { id: 'CAmJAFqHybs', title: '12. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    13: { id: 'GISfUPK39Y4', title: '13. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    14: { id: 'rhY1jAwn_2U', title: '14. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    15: { id: '76rRodJD8gQ', title: '15. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    16: { id: 'KKHOgxf13YY', title: '16. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    17: { id: 'xx4XE6Vc1C0', title: '17. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    18: { id: 'BF5_qOXWNdk', title: '18. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    19: { id: 'fbEhGs7U-GU', title: '19. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    20: { id: 'WssnbJqL3Kk', title: '20. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    21: { id: 'Ww6zBKyuXZk', title: '21. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    22: { id: 'luh-60-pYh8', title: '22. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    23: { id: 'EoJW8BymMpg', title: '23. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    24: { id: '-ZxGkJcUPmc', title: '24. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 },
    25: { id: 'W4rDyX9X5a0', title: '21–30. Cüz Hatim (25. Cüz) — Mehmet Çevik', juzSpan: [21, 30], introSec: 3 },
    26: { id: 'W4rDyX9X5a0', title: '21–30. Cüz Hatim (26. Cüz) — Mehmet Çevik', juzSpan: [21, 30], introSec: 3 },
    27: { id: 'W4rDyX9X5a0', title: '21–30. Cüz Hatim (27. Cüz) — Mehmet Çevik', juzSpan: [21, 30], introSec: 3 },
    28: { id: 'W4rDyX9X5a0', title: '21–30. Cüz Hatim (28. Cüz) — Mehmet Çevik', juzSpan: [21, 30], introSec: 3 },
    29: { id: 'W4rDyX9X5a0', title: '21–30. Cüz Hatim (29. Cüz) — Mehmet Çevik', juzSpan: [21, 30], introSec: 3 },
    30: { id: 'KZgvbAmlarY', title: '30. Cüz — Kurra Hafız Mehmet Çevik', introSec: 2 }
  }
};

export const RECITERS = [
  {
    id: 'abdulbasit_murattal',
    name: 'Abdulbasit Abdussamed',
    ar: 'عبد الباسط عبد الصمد',
    initials: 'AA',
    photoUrl: 'assets/reciters/abdulbasit.jpg',
    style: 'Kelime Senkronlu · Murattal · Mısır',
    mode: 'ayah',
    cdnId: null,
    hfWordTimingFolder: 'Abdul Basit Abdul Samad (Murattal)',
    hfEveryAyahExact: true,
    everyAyah: 'Abdul_Basit_Murattal_192kbps',
    islamicNet: { edition: 'ar.abdulbasitmurattal', bitrate: 192 },
    syncProfile: { activeStart: 0.02, activeEnd: 0.91 }
  },
  {
    id: 'mehmet_cevik',
    name: 'Kurra Hafız Mehmet Çevik Hoca',
    ar: 'الحافظ محمد چويك',
    initials: 'MÇ',
    photoUrl: 'assets/reciters/mehmet_cevik.jpg',
    style: 'Diyanet · İstanbul Tavrı · Ayet Ayet',
    mode: 'ayah',
    cdnId: null,
    diyanetFolder: 'ar_mehmetcevik',
    hatimFallback: true,
    everyAyah: null,
    islamicNet: null,
    localBase: 'audio/mehmet-cevik',
    syncProfile: { activeStart: 0.03, activeEnd: 0.92 }
  },
  {
    id: 'abdulbasit_mujawwad',
    name: 'Abdulbasit Abdussamed (Mücevved)',
    ar: 'عبد الباسط — مجود',
    initials: 'AM',
    photoUrl: 'assets/reciters/abdulbasit.jpg',
    style: 'Kelime Senkronlu · Mücevved · Mısır',
    mode: 'ayah',
    cdnId: 1,
    everyAyah: 'Abdul_Basit_Mujawwad_128kbps',
    islamicNet: { edition: 'ar.abdulbasitmujawwad', bitrate: 128 },
    syncProfile: { activeStart: 0.025, activeEnd: 0.90 }
  },
  {
    id: 'husary',
    name: 'Mahmud Halil el-Husari',
    ar: 'محمود خليل الحصري',
    initials: 'MH',
    photoUrl: 'assets/reciters/husary.jpg',
    style: 'Kelime Senkronlu · Murattal · Mısır',
    mode: 'ayah',
    cdnId: 6,
    everyAyah: 'Husary_128kbps',
    islamicNet: { edition: 'ar.husary', bitrate: 128 },
    syncProfile: { activeStart: 0.02, activeEnd: 0.92 }
  },
  {
    id: 'husary_mujawwad',
    name: 'Mahmud Halil el-Husari (Mücevved)',
    ar: 'الحصري — مجود',
    initials: 'HM',
    photoUrl: 'assets/reciters/husary.jpg',
    style: 'Kelime Senkronlu · Mücevved · Mısır',
    mode: 'ayah',
    cdnId: null,
    hfWordTimingFolder: 'Mahmoud Khalil Al Husary (Mujawwad)',
    hfEveryAyahExact: true,
    surahMp3Base: 'https://cdn.mp3quran.net/audio/mahmoud-husary/r2',
    mp3QuranReadId: 119,
    mp3QuranKey: 'mahmoud-husary',
    everyAyah: 'Husary_128kbps_Mujawwad',
    islamicNet: { edition: 'ar.husarymujawwad', bitrate: 128 },
    syncProfile: { activeStart: 0.025, activeEnd: 0.90 }
  },
  {
    id: 'minshawi',
    name: 'Muhammed Sıddık el-Minşavi',
    ar: 'محمد صديق المنشاوي',
    initials: 'MM',
    photoUrl: 'assets/reciters/minshawi.jpg',
    style: 'Kelime Senkronlu · Murattal · Mısır',
    mode: 'ayah',
    cdnId: 9,
    everyAyah: 'Minshawy_Murattal_128kbps',
    islamicNet: { edition: 'ar.minshawi', bitrate: 128 },
    syncProfile: { activeStart: 0.02, activeEnd: 0.91 }
  },
  {
    id: 'maher',
    name: 'Mahir el-Muaykili',
    ar: 'ماهر المعيقلي',
    initials: 'MK',
    photoUrl: 'assets/reciters/maher.jpg',
    style: 'Kelime Senkronlu · Murattal · Mekke',
    mode: 'ayah',
    cdnId: null,
    hfWordTimingFolder: 'Maher Al Muaiqly (Murattal)',
    surahMp3Base: 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1',
    mp3QuranReadId: 102,
    mp3QuranKey: 'maher-muaiqly',
    everyAyah: 'MaherAlMuaiqly128kbps',
    islamicNet: { edition: 'ar.mahermuaiqly', bitrate: 128 },
    syncProfile: { activeStart: 0.015, activeEnd: 0.94 }
  },
  {
    id: 'sudais',
    name: 'Abdurrahman es-Sudeys',
    ar: 'عبد الرحمن السديس',
    initials: 'AS',
    photoUrl: 'assets/reciters/sudais.jpg',
    style: 'Kelime Senkronlu · Kâbe İmamı',
    mode: 'ayah',
    cdnId: 3,
    everyAyah: 'Abdurrahmaan_As-Sudais_192kbps',
    islamicNet: { edition: 'ar.abdurrahmaansudais', bitrate: 192 },
    syncProfile: { activeStart: 0.015, activeEnd: 0.93 }
  },
  {
    id: 'shuraym',
    name: 'Suud eş-Şureym',
    ar: 'سعود الشريم',
    initials: 'SŞ',
    photoUrl: 'assets/reciters/shuraym.jpg',
    style: 'Kelime Senkronlu · Kâbe İmamı',
    mode: 'ayah',
    cdnId: 10,
    everyAyah: 'Saood_ash-Shuraym_128kbps',
    islamicNet: { edition: 'ar.saoodshuraym', bitrate: 128 },
    syncProfile: { activeStart: 0.015, activeEnd: 0.94 }
  },
  {
    id: 'dosari',
    name: 'Yasser el-Dosari',
    ar: 'ياسر الدوسري',
    initials: 'YD',
    photoUrl: 'assets/reciters/dosari.jpg',
    style: 'Kelime Senkronlu · Kâbe İmamı',
    mode: 'ayah',
    cdnId: 97,
    everyAyah: 'Yasser_Ad-Dussary_128kbps',
    islamicNet: null,
    syncProfile: { activeStart: 0.02, activeEnd: 0.93 }
  },
  {
    id: 'badr_alturki',
    name: 'Bedr et-Türkî (Badr Al-Turki)',
    ar: 'بدر التركي',
    initials: 'BT',
    photoUrl: 'assets/reciters/badr_alturki.jpg',
    style: 'Kelime Senkronlu · Kâbe İmamı · 114 Sure',
    mode: 'ayah',
    cdnId: null,
    hfWordTimingFolder: 'Badr Al Turki (Murattal)',
    surahMp3Base: 'https://cdn.mp3quran.net/audio/badr-turki/r1',
    mp3QuranReadId: 254,
    mp3QuranKey: 'badr-turki',
    everyAyah: null,
    islamicNet: null,
    syncProfile: { activeStart: 0.02, activeEnd: 0.93 }
  }
];

const HURUF_MUKATTAA_MAP = {
  'الم': 'الٓمٓ',
  'المص': 'الٓمٓصٓ',
  'الر': 'الٓر',
  'المر': 'الٓمٓر',
  'كهيعص': 'كٓهيعٓصٓ',
  'طسم': 'طسٓمٓ',
  'طس': 'طسٓ',
  'يس': 'يسٓ',
  'ص': 'صٓ',
  'حم': 'حمٓ',
  'عسق': 'عٓسٓقٓ',
  'ق': 'قٓ',
  'ن': 'نٓ'
};

const MEDDI_LAZIM_WORDS = [
  ['الضَّالِّينَ', 'الضَّآلِّينَ'],
  ['الضَّالُّونَ', 'الضَّآلُّونَ'],
  ['الْحَاقَّةُ', 'الْحَآقَّةُ'],
  ['الْحَاقَّةِ', 'الْحَآقَّةِ'],
  ['الطَّامَّةُ', 'الطَّآمَّةُ'],
  ['الصَّاخَّةُ', 'الصَّآخَّةُ'],
  ['دَابَّةٍ', 'دَآبَّةٍ'],
  ['دَابَّةٌ', 'دَآبَّةٌ'],
  ['دَابَّةً', 'دَآبَّةً'],
  ['كَافَّةً', 'كَآفَّةً']
];

function addAyahInitialWaslVowel(word) {
  if (!word || word.startsWith('ال') || !/^ا(?=[^\u064B-\u065F\u0670\u0653])/u.test(word)) {
    return word;
  }
  // Extract base Arabic letters with their attached harakat clusters
  const clusters = word.match(/[\u0621-\u064A][\u064B-\u065F\u0670\u034F]*/gu) || [];
  // Tajweed rule: if 3rd consonant carries Damma (ُ), initial Hamzat al-Wasl takes Damma (اُ), otherwise Kasra (اِ)
  const thirdCluster = clusters[2] || '';
  const vowel = thirdCluster.includes('\u064F') ? '\u064F' : '\u0650';
  return `ا${vowel}${word.slice(1)}`;
}

/**
 * Normalizes Quranic Arabic text to clean Türkiye / Diyanet Mushaf harakat conventions:
 * 1) Strips UTF-8 BOM (\uFEFF)
 * 2) Restores authentic Mushaf med (ٓ) on Hurûf-u Mukattaa & Medd-i Lâzım words
 * 3) Adds exact Tajweed opening vowel (اِ / اُ) on ayah-initial Hamzat al-Wasl verbs (e.g. اِهْدِنَا, اِقْرَأْ, اُدْخُلُوا)
 * 4) Removes colliding horizontal Fatha under vertical Superscript Alef (\u064E\u0670 -> \u0670)
 * 5) Places Unicode CGJ (\u034F) between Kasra/Kasratan and Shaddah (\u0650\u034F\u0651) so Esre ALWAYS
 *    renders BELOW the base letter and Şedde ABOVE the letter across all browsers and fonts.
 */
export function normalizeTurkishMushafArabic(arabicText, surahNumber = 0, ayahInSurah = 0) {
  let text = String(arabicText || '').replace(/\uFEFF/g, '').trim();
  if (!text) return '';

  const tokens = text.split(/\s+/);
  if (tokens.length > 0) {
    if ((ayahInSurah === 1 || (surahNumber === 42 && ayahInSurah === 2)) && HURUF_MUKATTAA_MAP[tokens[0]]) {
      tokens[0] = HURUF_MUKATTAA_MAP[tokens[0]];
    } else if (ayahInSurah > 0) {
      tokens[0] = addAyahInitialWaslVowel(tokens[0]);
    }
    text = tokens.join(' ');
  }

  for (const [plain, withMed] of MEDDI_LAZIM_WORDS) {
    if (text.includes(plain)) {
      text = text.split(plain).join(withMed);
    }
  }

  text = text
    .replace(/\u064E\u0670/g, '\u0670')
    .replace(/\u0651\u0650|\u0650\u0651/g, '\u0650\u034F\u0651')
    .replace(/\u0651\u064D|\u064D\u0651/g, '\u064D\u034F\u0651');

  return text;
}

export const BESMELE_ARABIC = normalizeTurkishMushafArabic('بِسْمِ اللَّهِ الرَّحْمٰنِ الرَّحِيمِ');

/**
 * Strips harakat, waqf marks, tatweel, and normalizes hamza/alef/ya/ta-marbuta
 * for fair phonetic Arabic word comparison in Hafızlık & Kıraat Kontrolü mode.
 */
export function normalizeArabicForSpeech(str) {
  return String(str || '')
    .replace(/[\uFEFF\u034F\u0640\u200C\u200D]/g, '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u06DE\u06E9\u08D0-\u08FF]/gu, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىی]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/[ةۀ]/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\u0621-\u064A\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const FALLBACK_FATIHA = {
  surahNumber: 1,
  pageNumber: 1,
  translationId: 'tr.yildirim',
  ayahs: [
    {
      number: 1,
      surahNumber: 1,
      numberInSurah: 1,
      page: 1,
      juz: 1,
      sajda: false,
      arabic: normalizeTurkishMushafArabic('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', 1, 1),
      transliteration: 'Bismillâhirrahmânirrahîm.',
      translation: 'Rahmân ve Rahîm Allah\'ın adıyla.'
    },
    {
      number: 2,
      surahNumber: 1,
      numberInSurah: 2,
      page: 1,
      juz: 1,
      sajda: false,
      arabic: normalizeTurkishMushafArabic('الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ', 1, 2),
      transliteration: 'Elhamdü lillâhi rabbil\'âlemîn.',
      translation: 'Hamd, bütün âlemlerin Rabbi Allah\'a mahsustur.'
    },
    {
      number: 3,
      surahNumber: 1,
      numberInSurah: 3,
      page: 1,
      juz: 1,
      sajda: false,
      arabic: normalizeTurkishMushafArabic('الرَّحْمَٰنِ الرَّحِيمِ', 1, 3),
      transliteration: 'Errahmânirrahîm.',
      translation: 'O Rahmândır, Rahîmdir.'
    },
    {
      number: 4,
      surahNumber: 1,
      numberInSurah: 4,
      page: 1,
      juz: 1,
      sajda: false,
      arabic: normalizeTurkishMushafArabic('مَالِكِ يَوْمِ الدِّينِ', 1, 4),
      transliteration: 'Mâliki yevmiddîn.',
      translation: 'Din gününün, hesap gününün tek hâkimidir.'
    },
    {
      number: 5,
      surahNumber: 1,
      numberInSurah: 5,
      page: 1,
      juz: 1,
      sajda: false,
      arabic: normalizeTurkishMushafArabic('إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ', 1, 5),
      transliteration: 'İyyâke na\'büdü ve iyyâke neste\'în.',
      translation: 'Yalnız Sana ibadet eder, yalnız Senden medet umarız.'
    },
    {
      number: 6,
      surahNumber: 1,
      numberInSurah: 6,
      page: 1,
      juz: 1,
      sajda: false,
      arabic: normalizeTurkishMushafArabic('اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ', 1, 6),
      transliteration: 'İhdinessırâtal müstakîm.',
      translation: 'Bize doğru yolu, hidâyet yolunu göster.'
    },
    {
      number: 7,
      surahNumber: 1,
      numberInSurah: 7,
      page: 1,
      juz: 1,
      sajda: false,
      arabic: normalizeTurkishMushafArabic('صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ', 1, 7),
      transliteration: 'Sırâtallezîne en\'amte aleyhim ğayrilmağdûbi aleyhim ve leddâllîn.',
      translation: 'Nimetine erdirdiğin kimselerin yolunu; gazaba uğrayanların ve sapıtanların yolunu değil!'
    }
  ]
};

export function normalizeTurkish(str) {
  return (str || '')
    .toLowerCase()
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/['’\-]/g, '')
    .trim();
}

export function toArabicDigits(num) {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/\d/g, (d) => digits[Number(d)]);
}

export function getSurahMeta(surahNumber) {
  return SURAHS.find((s) => s.number === Number(surahNumber)) || SURAHS[0];
}

export function getReciterById(id) {
  return RECITERS.find((r) => r.id === id) || RECITERS[0];
}

export function getTranslationName(id) {
  return TRANSLATIONS.find((t) => t.id === id)?.name || 'Suat Yıldırım';
}

const STANDALONE_QURAN_MARKS_RE = /^[\u034F\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u06DE\u06E9]+$/u;

/**
 * Splits Arabic Quran text into clean visual words, attaching standalone waqf/secavend
 * marks (ۖ ۗ ۘ ۙ ۚ ۛ ۜ ۩) to the preceding word so they never render as orphan dotted circles.
 */
export function tokenizeArabicWords(arabicText) {
  const rawTokens = (arabicText || '').replace(/\uFEFF/g, '').trim().split(/\s+/).filter(Boolean);
  const words = [];

  for (const token of rawTokens) {
    if (STANDALONE_QURAN_MARKS_RE.test(token)) {
      if (words.length > 0) {
        words[words.length - 1] = `${words[words.length - 1]} ${token}`;
      } else {
        words.push(token);
      }
      continue;
    }
    words.push(token);
  }
  return words;
}

/**
 * Estimates relative spoken duration weight of an Arabic Quran word,
 * accounting for maddah elongation, shaddah, long vowels, and final waqf stretch.
 */
export function computeArabicWordWeight(word, isLastWord = false) {
  if (!word) return 1.5;
  const cleaned = word.replace(/[\uFEFF\u034F\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u06DE\u06E9\u08D0-\u08FF\s]/gu, '');
  let baseCount = cleaned.replace(/^ٱ/u, '').replace(/وا$/u, 'و').length;
  baseCount = Math.max(1.2, baseCount);

  const maddCount = (word.match(/\u0653/gu) || []).length; // Medd-i Muttasıl / Munfasıl / Lâzım
  const shaddahCount = (word.match(/\u0651/gu) || []).length;
  const longVowelCount = (word.match(/[\u0670اويى]/gu) || []).length;

  let weight = baseCount + maddCount * 2.8 + shaddahCount * 0.75 + longVowelCount * 0.45;
  if (isLastWord) {
    weight += 1.5; // Natural Medd-i Ârız / waqf pause on final word of ayah
  }
  return Math.max(1.5, weight);
}

export function getJuzPageRange(juzNumber) {
  const juz = Math.max(1, Math.min(30, Number(juzNumber) || 1));
  const cur = JUZ_LIST[juz - 1];
  const next = JUZ_LIST[juz];
  const startPage = cur ? cur.page : 1;
  const endPage = next ? next.page - 1 : 604;
  const pages = [];
  for (let p = startPage; p <= endPage; p++) {
    pages.push(p);
  }
  return { juz, startPage, endPage, pages };
}

export function getPageWeightInJuz(pageNumber) {
  const p = Number(pageNumber) || 1;
  if (p === 1) return 0.36; // Fâtiha (7 short ayahs)
  if (p === 2) return 0.42; // Bakara 1-5 (5 ayahs)
  if (p === 604) return 0.56; // İhlâs, Felak, Nâs
  if (p >= 596) return 0.82; // Very short surahs in Juz 30
  if (p >= 582) return 0.9; // Juz 30 pages
  return 1.0; // Standard 15-line Medine Mushaf page
}

/**
 * Computes [startSec, endSec] windows for every Mushaf page covered by a Hatim video.
 * Handles both single-Juz videos and multi-Juz combined fallback recordings.
 * When `realPageWeightsMap` (computed from the Cüz's actual Arabic text) is supplied,
 * each page's share matches its true phonetic spoken density rather than uniform 1.0 guesses.
 */
export function computeHatimPageTimeline(
  juzNumber,
  totalDurationSec,
  videoRec = null,
  realPageWeightsMap = null
) {
  const dur = Number(totalDurationSec) || 0;
  if (dur <= 0) return [];

  const span = Array.isArray(videoRec?.juzSpan) ? videoRec.juzSpan : [juzNumber, juzNumber];
  const startJuz = Math.max(1, Math.min(30, span[0]));
  const endJuz = Math.max(startJuz, Math.min(30, span[1]));

  const firstPage = getJuzPageRange(startJuz).startPage;
  const lastPage = getJuzPageRange(endJuz).endPage;

  const introSec = Math.min(Math.max(0, Number(videoRec?.introSec) || 2), dur * 0.03);
  const outroSec = Math.min(3, dur * 0.02);
  const usableDur = Math.max(1, dur - introSec - outroSec);

  // Average real page weight for normalization when mixing real weights (current Cüz)
  // with estimated weights (other Cüzs in a multi-Juz combined recording)
  let avgRealWeight = 0;
  if (realPageWeightsMap) {
    const vals = Object.values(realPageWeightsMap).filter((v) => Number.isFinite(v) && v > 0);
    if (vals.length) {
      avgRealWeight = vals.reduce((a, b) => a + b, 0) / vals.length;
    }
  }

  const pageWeights = [];
  let totalWeight = 0;
  for (let p = firstPage; p <= lastPage; p++) {
    let w;
    if (realPageWeightsMap && Number.isFinite(realPageWeightsMap[p]) && realPageWeightsMap[p] > 0) {
      w = avgRealWeight > 0 ? realPageWeightsMap[p] / avgRealWeight : realPageWeightsMap[p];
    } else {
      w = getPageWeightInJuz(p);
    }
    pageWeights.push({ page: p, weight: w });
    totalWeight += w;
  }

  const timeline = [];
  let cursor = introSec;
  for (const entry of pageWeights) {
    const segDur = (entry.weight / (totalWeight || 1)) * usableDur;
    timeline.push({
      page: entry.page,
      startSec: cursor,
      endSec: cursor + segDur
    });
    cursor += segDur;
  }
  return timeline;
}


// ============================================================================
// Mushaf İşaretleri: Tilavet Secdesi (14+1), Sekte (4), Vakıf (Durak) İşaretleri
// ============================================================================
export const SAJDA_AYAHS = {
  '7:206': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (A\'râf 206)' },
  '13:15': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Ra\'d 15)' },
  '16:50': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Nahl 49-50)' },
  '17:109': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (İsrâ 107-109)' },
  '19:58': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Meryem 58)' },
  '22:18': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Hac 18)' },
  '22:77': { type: 'safii', note: 'Tilavet Secdesi (Şâfiî mezhebine göre — Hac 77)' },
  '25:60': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Furkân 60)' },
  '27:26': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Neml 25-26)' },
  '32:15': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Secde 15)' },
  '38:24': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Sâd 24)' },
  '41:38': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Fussilet 37-38)' },
  '53:62': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Necm 62)' },
  '84:21': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (İnşikâk 21)' },
  '96:19': { type: 'vacip', note: 'Tilavet Secdesi Ayeti (Alak 19)' }
};

export const SEKTE_AYAHS = {
  '18:1': { word: 'عِوَجَا', note: 'Sekte: "İvecâ" kelimesinde nefes almadan kısa duraklama yapılır (Kehf 1-2)' },
  '36:52': { word: 'مَرْقَدِنَا', note: 'Sekte: "Merkadinâ" kelimesinde nefes almadan kısa duraklama yapılır (Yâsîn 52)' },
  '75:27': { word: 'مَنْ', note: 'Sekte: "Men râk" geçişinde nefes almadan kısa duraklama yapılır (Kıyâme 27)' },
  '83:14': { word: 'بَلْ', note: 'Sekte: "Bel râne" geçişinde nefes almadan kısa duraklama yapılır (Mutaffifîn 14)' }
};

export const WAQF_MARKS = {
  '\u06D6': { symbol: 'ۖ', name: 'Sılâ (صلى)', desc: 'Geçmek evlâdır, durmak da câizdir.' },
  '\u06D7': { symbol: 'ۗ', name: 'Kılâ (قلى)', desc: 'Durmak evlâdır, geçmek de câizdir.' },
  '\u06D8': { symbol: 'ۘ', name: 'Vakf-ı Lâzım (مـ)', desc: 'Mânâ bozulmaması için mutlaka durulmalıdır.' },
  '\u06D9': { symbol: 'ۙ', name: 'Lâ (لا)', desc: 'Durulmaz; durulursa bir önceki kelimeden alınır.' },
  '\u06DA': { symbol: 'ۚ', name: 'Vakf-ı Câiz (ج)', desc: 'Durmak da geçmek de câizdir.' },
  '\u06DB': { symbol: 'ۛ', name: 'Muânaka (∴ ∴)', desc: 'İki işaretten yalnızca birinde durulur.' },
  '\u06DC': { symbol: 'ۜ', name: 'Sîn (س)', desc: 'Hafif sekte / sîn ile okunur.' }
};

export function getSajdaInfo(surahNumber, numberInSurah) {
  return SAJDA_AYAHS[`${surahNumber}:${numberInSurah}`] || null;
}

export function getSekteInfo(surahNumber, numberInSurah) {
  return SEKTE_AYAHS[`${surahNumber}:${numberInSurah}`] || null;
}

export function getJuzStartAt(surahNumber, numberInSurah) {
  return JUZ_LIST.find((j) => j.surah === Number(surahNumber) && j.ayah === Number(numberInSurah)) || null;
}
