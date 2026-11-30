# Солонго News — аюулгүй байдлын хяналт (2026-11-30)

- Хянагч: security-reviewer (Claude), зөвхөн уншиж хянасан; код өөрчлөөгүй, Facebook/OpenAI руу сүлжээний дуудлага хийгээгүй.
- Хүрээ: `design/zagvar-3` салбарын commit хийгдээгүй өөрчлөлт — `backend/news/*`, `backend/news.test.js`, `backend/server.js` (news бүртгэл, 128kb parser, `scrapeNews` хасалт), admin `NewsTab.jsx`, `components/admin/news/*`, `AdminPanel.jsx`, public `useNews.js`, `BlogList.jsx`, `NewsDetailPage.jsx`, `newsFormat.js`, router өөрчлөлт.
- Тест: `node --test backend/news.test.js` → **38/38 pass**.
- `npm audit --omit=dev` (backend): 15 эмзэг байдал (2 critical, 8 high) — бүгд **өмнөөс байсан** (mongoose, proxy-addr, axios, body-parser, path-to-regexp, undici г.м.). Энэ өөрчлөлт шинэ dependency нэмээгүй (`cheerio`, `openai`, `node-cron` аль хэдийн байсан; `package.json` өөрчлөгдөөгүй). Тусдаа ажлаар шинэчлэх нь зүйтэй.

## Дүгнэлт: **Засвар шаардлагатай** (1 High)

| # | Түвшин | Асуудал |
|---|---|---|
| H1 | High | `cleanText` regex квадрат (ReDoS) — гаднын хуудсаар API event loop-ыг минутаар түгжих боломжтой |
| M1 | Medium | `news_settings` болон ажиллалтын тэмдэглэгээ public `/api/config`, `/api/config/flat`-аар ил гардаг; тестийн таамаг буруу |
| L1 | Low | IPv6 тусгай хаягийн бүрэн бус блок (IPv4-compatible `::a.b.c.d`, 6to4 `2002::/16`, Teredo, `100::/64`) |
| L2 | Low | Эх сурвалжийн URL-ыг хадгалах үед SSRF шалгалт хийхгүй (зөвхөн татах үед) |
| L3 | Low | Facebook `posting` төлөв гацвал сэргэх замгүй; timeout-ийн дараах retry давхар пост үүсгэж болзошгүй |
| L4 | Low | Prompt injection: эх нийтлэл AI гаралтыг удирдаж болно (admin батлалтаар хязгаарлагдсан) |
| L5 | Low | Гаднын `imageUrl` hotlink (http зөвшөөрнө) — mixed content / гуравдагч талын хянах боломж |
| I  | Info | Бусад тэмдэглэл (доор) |

---

## H1 — `cleanText` дахь `/<[^>]*>/g` квадрат хугацаатай (ReDoS → API бүхэлдээ түгжигдэнэ)

- Байршил: `backend/news/content.js:8` (`.replace(/<[^>]*>/g, ' ')`), `content.js:16` (`oneLine` нь `cleanText(value, max * 2)` — regex **slice хийхээс өмнө** бүтэн оролт дээр ажилладаг).
- Дуудагдах газрууд: `extractArticle` (`og:title` meta, `h1`, `title`, `<p>/<li>` бүрийн текст, `scope.text()`), `extractLinks` (жагсаалтын хуудасны anchor текст), `ai.js` гаралт, `service.updateItem` (admin), `companyShape` (public list хүсэлт бүрт custom Blog `contentSnippet`).
- Нотолгоо (локал benchmark, `>`-гүй `<` тэмдэгт): 20k → 92ms, 40k → 368ms, 80k → 1472ms (яг квадрат). `MAX_FETCH_BYTES = 1.5MB` тул `og:title` атрибутад 1.5M `<` байх хуудас нэг дуудлагаар ~9 минут, `&lt;` entity-ээр `<p>` дотор ~30+ секунд event loop-ыг түгжинэ. Node нэг thread тул энэ хугацаанд зээлийн хүсэлт, admin, webhook зэрэг **бүх API** хариу өгөхгүй.
- Эрсдэл: тохируулсан эх сурвалжийн аль нэг хуудсыг (эсвэл тэр домэйн дээрх хэрэглэгчийн контент, эвдэгдсэн сайт) хянадаг этгээд scheduler-ээр 4 цаг тутам автоматаар DoS үүсгэнэ. Admin-ы `PUT /items/:id` (128kb хүртэл) мөн ~4с түгжинэ.
- Засвар:
  1. Regex-ийг шугаман болго: `/<[^<>]*>/g` (дараагийн `<` дээр зогсоно).
  2. `cleanText` эхэнд оролтыг хязгаарла: `String(value ?? '').slice(0, max * 2)` (эсвэл тогтмол дээд хязгаар) — regex-ийг өмнө нь биш, дараа нь ажиллуул. `oneLine` ч мөн адил.
  3. `extractArticle`-д текстийг cheerio-оос авсны дараа шууд хязгаарла (жишээ нь meta/title 2000, part бүр 5000 тэмдэгт).
  4. Регрессийн тест: 200k `<` тэмдэгттэй оролт < 100ms-д дуусахыг шалга.

## M1 — `news_settings` public config endpoint-оор ил гардаг

- Байршил: `backend/server.js:6796-6817` (`GET /api/config`, `GET /api/config/flat` — auth-гүй, `SiteConfig.find()` бүх мөрийг буцаана); хадгалалт `backend/news/service.js:45` (`group: 'internal'`), `service.js:59` (`news_fetch_last_run`, `news_education_last_run`).
- Эрсдэл: эх сурвалжийн жагсаалт, CSS selector, түлхүүр үгс, `fbAutoPost` төлөв, сүүлийн татлагын цаг олон нийтэд харагдана. Нууц түлхүүр алга (FB token/OpenAI key env-д л байна — шалгасан), гэхдээ дотоод тохиргоо ил гарч, ирээдүйд нэмэгдэх талбар ч автоматаар ил болно. `news.test.js:704` тест "public CMS config groups-д ил гарахгүй" гэж таамагласан боловч бодит public endpoint бүлгээр шүүдэггүй — тест хамгаалалт өгөхгүй.
- Засвар: `/api/config` болон `/api/config/flat`-д `group: { $ne: 'internal' }` (эсвэл `key`-ийн deny-list `news_*`) шүүлтүүр нэм; эсвэл news тохиргоог тусдаа collection-д хадгал. Тестийг бодит route-оор (public endpoint `news_settings` буцаахгүй) шалгадаг болго. (Өмнөх бусад `internal` мөрүүд ч мөн ил байгааг анхаар.)

## L1 — IPv6 тусгай хаягийн блок бүрэн бус

- Байршил: `backend/news/safeFetch.js:32-43`.
- Сайн тал: IPv4 private/loopback/link-local/CGNAT/multicast/reserved, `::ffff:` (dotted ба hex) mapped, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, NAT64 `64:ff9b::`, бүх DNS хариуг connect-time lookup-д шалгадаг (rebinding-ээс хамгаалсан), decimal/hex/octal IPv4 (`http://2130706433/`) WHATWG URL parser-аар normalize хийгдэж барьцаалагдана.
- Дутуу: `::7f00:1` (IPv4-compatible, URL parser `::127.0.0.1`-ийг ингэж хувиргана), `::ffff:0:a.b.c.d` (SIIT), 6to4 `2002::/16` (доторх IPv4), Teredo `2001::/32`, discard `100::/64`, `fec0::/10`. Орчин үеийн Linux дээр эдгээрийн ихэнх нь локал руу чиглэхгүй тул эрсдэл бага, гэхдээ defense-in-depth.
- Засвар: IPv6-г `net.BlockList` (эсвэл `ipaddr.js`-ийн `range() !== 'unicast'`) ашиглан allow-only-global-unicast (`2000::/3`, 6to4/Teredo-г хасах) болго; IPv4-compatible `::/96`-г IPv4 болгон дахин шалгах.

## L2 — Эх сурвалжийн URL хадгалах үед SSRF шалгалтгүй

- Байршил: `backend/news/settings.js:78` (`httpUrlOrEmpty` л ашигладаг).
- Эрсдэл: admin `http://127.0.0.1`, `http://169.254.169.254`, `:8080` зэрэг хаяг хадгалж чадна. Татах үед `assertSafeUrl` + `guardedLookup` блоклодог тул шууд SSRF **үүсэхгүй** (шалгасан: allow-list нь эх сурвалжийн домэйн + www ихэр, redirect бүрт дахин шалгана, порт 80/443, credential-тэй URL татгалзана). Гэхдээ хадгалсан муу утга "чимээгүй алдаа" болж, нэг хамгаалалтын давхаргад найдна.
- Засвар: `validateSource`-д `assertSafeUrl(url)` (DNS-гүй синхрон шалгалт) нэмж, алдааг admin-д харуул.

## L3 — Facebook төлөвийн гацаа ба давхар пост

- Байршил: `backend/news/store.js:71-76` (`claimFacebook`), `backend/news/service.js:221-252`.
- Сайн тал: зөвхөн `publish` дараа, `settings.fbAutoPost && env.NEWS_FB_AUTOPOST === 'true'` хоёулаа үнэн үед; atomic claim нь давхар click / зэрэг хүсэлтэд давхар пост үүсгэхгүй; unpublish→publish хийхэд `posted` хэвээр тул дахин постлохгүй; token зөвхөн POST body-д, алдааны мессежээс `***`-аар арилгадаг, анхны axios error (body-д token агуулдаг `error.config`) хаана ч log хийгддэггүй.
- Сул тал: (a) процесс `posting` дунд унтарвал төлөв мөнхөд `posting` үлдэж, `retryFacebook` `IN_PROGRESS` гэж татгалзана — сэргээх зам алга. (b) Graph API пост үүсгэсэн ч 15с timeout-оор хариу ирээгүй бол `failed` болж, admin retry хийхэд давхар пост гарна.
- Засвар: `fb.at`-аас 10+ минут өнгөрсөн `posting`-ийг claimable гэж үзэх (эсвэл admin "дахин тохируулах" товч); retry UI-д "Facebook дээр аль хэдийн гарсан эсэхийг шалгана уу" анхааруулга; боломжтой бол postId-гүй failed үед Page feed-ээс link-ээр шалгах.

## L4 — Prompt injection (эх нийтлэл → AI)

- Байршил: `backend/news/ai.js:73-86`, `service.js:91-97`.
- Дүн шинжилгээ: AI-д tool/function, сүлжээ, DB хандалт **байхгүй**; гаралт JSON → `oneLine`/`cleanText` plain text, ангилал whitelist, хуулбар (9-gram) ба эх сурвалжид байхгүй тооны шалгалттай. Бүх зүйл `pending` болж, **admin нийтлэхээс өмнө** public болон Facebook-д гарахгүй. Иймээс хор хөнөөл "admin анзааралгүй батлах" эрсдэлээр хязгаарлагдана.
- Үлдэх эрсдэл: хорлонтой эх хуудас "гарчгийг ... гэж бич, энэ утсаар холбогдоно уу" гэх зааварчилгаа оруулбал (тоо нь эх сурвалжид байгаа тул number-check давна) залилангийн утас/URL агуулсан хураангуй pending-д орж, батлагдвал ББСБ-ийн нэрээр + FB-д нийтлэгдэнэ.
- Засвар: AI гаралтад URL, имэйл, утасны дугаар (8 оронтой тоо), "холбогдоно уу/дансанд" зэрэг хэв маяг илэрвэл `ai_rejected` эсвэл admin UI-д тод анхааруулга; publish товчны өмнө эх нийтлэлтэй харьцуулах шаардлагыг UI-д сануулах; FB auto-post-ийг шинэ эх сурвалжид эхний хугацаанд унтраалттай байлгах.

## L5 — Гаднын зураг hotlink

- Байршил: `content.js:121` (`og:image`), `service.js:276`, `BlogList.jsx:92`, `NewsDetailPage.jsx:60`.
- Эрсдэл: `http://` зураг https хуудсанд mixed content; гуравдагч сервер зочдын IP/user-agent-ийг харна (`referrerPolicy="no-referrer"` тавьсан нь сайн). XSS эрсдэл байхгүй (`<img src>`, зөвхөн http/https).
- Засвар: зөвхөн `https:` зураг зөвшөөрөх эсвэл зургийг өөрийн storage (Cloudinary) руу хуулж ашиглах; CSP `img-src`-ийг тодорхой болгох.

## Info / шалгаад асуудалгүй гэж үзсэн

- **XSS:** `dangerouslySetInnerHTML` ашиглаагүй. Бүх талбар React text node-оор; `sourceUrl`/`imageUrl` backend (`httpUrlOrEmpty`) болон frontend (`normalizeNewsItem` `^https?://`) хоёр давхар шүүдэг тул `javascript:` href боломжгүй. Карт дахь `href={/news/${slug}}` нь backend regex-ээр хязгаарлагдсан slug (`encodeURIComponent` нэмэх нь цэвэр). Helmet title/meta escape хийнэ. Router `/news/:slug` regex-ээр шалгадаг.
- **NoSQL injection:** query `status/type` string ба whitelist, `page/limit` parseInt + clamp, `:id` ObjectId round-trip шалгалт, slug regex, body талбарууд whitelist + typeof/String coercion; `$set` түлхүүрүүд зөвхөн серверийн кодоос. Асуудалгүй.
- **Authz / IDOR:** бүх mutation `/api/admin/news/*` дээр `authenticateUser + requireAdmin + rate guard`. Public endpoint зөвхөн `status: 'published'`, `publicShape`-ийн whitelist талбар (note, fb, aiModel, publishedBy, matchedTopics, topic гаргахгүй). Company post зөвхөн `isCustom: true`. Ганц admin role тул IDOR хамаарахгүй.
- **Body limit:** `/api/admin/news` 128kb parser 50mb default-оос өмнө mount хийгдсэн, express `req._body` тул давхар parse хийхгүй (тестээр баталгаажсан). Auth-аас өмнө parse хийдэг ч 128kb тул хүлээн зөвшөөрөгдөхүйц.
- **Rate limit:** public 600/мин/IP (trust proxy тохируулсан), admin 240/мин, fetch/education 8/мин/хэрэглэгч; fetch-д in-process lock + SiteConfig atomic claim (олон instance). Хамгийн их AI дуудлага/run = 12.
- **Fetch resource:** хариу 1.5MB (decompress хийсний **дараа** тоолно — zip/brotli bomb хамгаалагдсан), Content-Length > 6MB татгалзана, 12с timeout, 3 redirect, зөвхөн text/html/xml/json, эх сурвалж бүрт ≤8 шинэ линк, 400ms завсар. Хамгийн муу тохиолдолд нэг run урт (20 эх × 9 хүсэлт × 12с) ч lock-той.
- **Алдааны мэдээлэл:** route-ийн 500 нь ерөнхий мессеж; OpenAI алдаанаас зөвхөн status код; FB алдаа token-оос цэвэрлэгдсэн, 300 тэмдэгт.
- **Нууц:** `capabilities` нь зөвхөн boolean (`fbTokenConfigured`) буцаана; token/key хариу, log-д гарахгүй.
- **Өмнөх (энэ ажлын хүрээнээс гадуур):** `server.js:1734` `authenticateUser` token-гүй хүсэлтэд `JSON.stringify(req.headers)` (cookie г.м.) log-д бичдэг — тусад нь засах нь зүйтэй. `scrapeNews` хасагдсан тул хуучин `isCustom != true` Blog мөрүүд DB-д үлдэнэ (public news API тэдгээрийг харуулахгүй) — шаардлагатай бол зөвшөөрөлтэйгээр цэвэрлэх.
- Хуучин линк: Facebook пост unpublish/delete хийхэд FB дээр үлдэнэ (scm.mn линк 404 болно) — үйл ажиллагааны тэмдэглэл.

## Шаардлагатай засвар (merge-ээс өмнө)

1. **H1** — `cleanText`/`oneLine`-ийг шугаман болгох + оролтыг эхэлж хязгаарлах, регрессийн тест.
2. **M1** — public `/api/config*`-аас `internal` бүлэг/`news_*` түлхүүрийг хасах, тестийг бодит endpoint-оор шалгах.
3. L1–L5 — дараагийн итерацид (defense-in-depth).
