# Солонго News — код хяналт ба шийдэл (2026-11-30)

Хянагчийн тайлан файл болж хадгалагдаагүй тул координаторын жагсаалтыг олдвор болгон, шийдлийг нь хамт бичив. Аюулгүй байдлын тайлан: `solongo-news-security-2026-11-30.md`.

| # | Түвшин | Олдвор | Шийдэл |
|---|---|---|---|
| 1 | High | `cleanText` / `oneLine` дахь `/<[^>]*>/g` квадрат (ReDoS) | Оролтыг regex-ээс өмнө `slice`, `/<[^<>]*>/g`, ` *\n *` regex-ийг `split('\n').map(trim)` болгов. `ai.js` (`numbersOf`, `foreignContacts`, `parseJsonObject`) болон `extractArticle` (огнооны текст, og:image) дээр оролтын хязгаар нэмэв. Тест: 1.5MB `<`, зай, `<a`, `\n \n`, `1 1 1` оролт тус бүр <200ms; hostile HTML-ээр `extractArticle`/`extractLinks` хурдан. |
| 2 | High | `news_settings`, `news_*_last_run` нь public `/api/config*`-аар ил | `backend/publicConfig.js` (шинэ): `group !== 'internal'` ба `key` нь `news_`/`_`-ээр эхлээгүй мөрийг л буцаана (Mongo шүүлтүүр + санах ойн хоёр дахь шүүлтүүр). `server.js` энэ handler-ийг ашиглана; алдааны хариу ерөнхий. Frontend-д хэн ч internal группийг public-аар уншдаггүйг шалгасан. Тест: бодит handler-ууд, бүх мөр буцаадаг fake `SiteConfig`-тэй. |
| 3 | Medium | Facebook: persist алдаа, гацсан `posting` | Graph пост амжилттай болсны дараа хадгалалт унавал 2 удаа оролдоно, дараа нь `fb.status='unknown'` + `postId` хадгална (хэзээ ч `failed` биш), log-д зөвхөн id. Хариугүй (timeout) алдаа `ambiguous` → `unknown`. `unknown` эсвэл 10 минутаас хэтэрсэн `posting` дээр энгийн retry хаалттай (`NEEDS_CHECK`); админ `POST /items/:id/facebook/resolve {action:'posted'|'failed'}` -ээр шийднэ (давхар пост болзошгүй гэсэн анхааруулгатай). UI: "Шалгах шаардлагатай" шар хайрцаг, хоёр товч. |
| 4 | Medium | AI төсөв эхний эх сурвалжид бүгд очдог | `runFetch` нь эх сурвалж бүрийн дарааллыг бэлтгээд round-robin-аар нэг нийтлэл ээлжлэн боловсруулна. Тест: 3 эх × 8 нийтлэл, төсөв 12 → 4/4/4. |
| 5 | Medium | `numbersOf` "2023, 2024"-ийг 20232024 болгодог; tombstone мөнхийн | Тоо бүрийг тусад нь (`\d+(?:[.,]\d+)*`) задлана. Түр зуурын/баталгаажуулалтын алдаа (`too_short`, `ai_rejected`, `ai_error`) нь `attempts`/`retryAt` бүхий tombstone: n-р оролдлого n×12 цагийн дараа, дээд тал нь 3 удаа, дараа нь байнгын. `off_topic` ба устгасан нь байнгын. Амжилттай retry нь тухайн мөрийг `pending` болгон сэргээнэ (давхар мөр үүсэхгүй). |
| 6 | Medium | Админ жагсаалтад хуудаслалт байхгүй | `adminList` `limit+1`-ээр `hasMore`/`page` буцаана; `NewsQueue` дээр "Өмнөх / Цааш" ба хуудасны дугаар. |
| 7 | Medium | `act()` нь `save()`-ээс цөөн талбар хадгална | Хоёулаа нэг `payload()` (imageUrl, imageCredit орно) ашиглана. |
| 8 | Medium | Mongo store-д тест алга | `news.hardening.test.js`: бичигдсэн дуудлага + бодит Mongoose cast/validation (`update` $set/$unset cast, буруу cast алдаа, `claimFacebook` filter, `existingUrls` $nor retry, list/public projection, `isValidId`, schema enum/maxlength, partial unique index, duplicate key → `DuplicateError`). mongodb-memory-server ашиглаагүй. |
| 9a | Low | Ашиглагдаагүй import | `server.js`-ээс `rss-parser`, `cheerio` import болон үлдсэн `parser` хувьсагчийг устгав. |
| 9b | Low | Үхсэн файл | `NewsReader.jsx`, `blogLinks.js` устгав (хаана ч import хийгдээгүй). |
| 9c | Low | `/news/`, `/blog` | `/news/` → жагсаалт; `/blog`, `/news/` → `history.replaceState`-ээр `/news`. |
| 9d | Low | `uniqueSlug` давхцалд 500 | `transition` нь `DuplicateError` дээр шинэ slug-аар 3 хүртэл дахин оролдоно. Тест. |
| 9e | Low | `publicList` body-г ачаалдаг | Mongo `select('-body …')`, memory store ижил; `publicBySlug` body-тэй. Тест. |
| 9f | Low | Боловсролын давхар үүсгэлт | Процесс доторх түгжээ (`IN_PROGRESS`) + 10 минутын дотор ижил сэдвийн давхардлыг 409 (`DUPLICATE`). |
| 9g | Low | Education claim AI алдаанд үрэгддэг | Алдаа гарвал claim-ийг буцааж (`releaseRun`) дараагийн tick дахин оролдоно. Тест. |
| 9h | Low | `getSettings` DB алдаанд идэвхтэй default | Scheduler/posting дээр fail-closed (`fetchEnabled=false`, `fbAutoPost=false`, education унтраалттай); админ уншилт `failClosed:false` ба алдааг харуулна. Тест. |
| 9i | Low | Гараар татсаны дараа жагсаалт шинэчлэгдэхгүй | `runFetch` нь эхний `await`-ийн өмнө `fetchRunning`-ийг тохируулна; `NewsTab` нь "хүлээж буй" төлөвтэй, `lastFetch.at` өөрчлөгдөх хүртэл (≤3 мин) 3 секунд тутам асууж, дуусахад жагсаалтыг шинэчилнэ. |
| 10a | Low | IPv6 | `net.BlockList`-ээр зөвхөн `2000::/3` зөвшөөрч, `2001::/23` (Teredo, protocol), `2001:db8::/32`, `2002::/16` (6to4), `3fff::/20`-ийг хаав; `::7f00:1`, `100::/64`, `64:ff9b::`, `fec0::` гэх мэт нь `2000::/3`-ээс гадуур тул хаагдана; `::ffff:` mapped нь IPv4 шалгалтаар. Тест. |
| 10b | Low | Эх сурвалжийн URL хадгалахад SSRF шалгалтгүй | `validateSource` нь `assertSafeUrl` ашиглана (localhost, хувийн IP, порт, credential татгалзана). Тест. |
| 10c | Low | AI гаралтад гадаад URL/имэйл/утас | `foreignContacts`: эх сурвалжид байхгүй URL, имэйл, 8+ оронтой утас бүхий хураангуйг `invalid` гэж татгалзаж retry tombstone үүсгэнэ. Тест. |
| 10d | Low | Зураг http | Зөвхөн `https:` (backend `httpsUrlOrEmpty`, frontend `normalizeNewsItem`, админ засвар). |

## Хийгээгүй / анхааруулга

- Өмнөх scrape-ээр үүссэн `isCustom` биш `Blog` бичлэгүүдийг **устгаагүй** (өгөгдөл устгахад хэрэглэгчийн зөвшөөрөл хэрэгтэй). Шинэ UI тэдгээрийг харуулахгүй: нийтийн API зөвхөн `isCustom: true`-г нэмдэг, fallback ч `?isCustom=true`.
- Хуучин `GET /api/blogs` (isCustom шүүлтүүргүй) route-ыг өөрчлөөгүй.
- Бодит MongoDB, OpenAI, Facebook-тэй ажиллагаа шалгагдаагүй.
