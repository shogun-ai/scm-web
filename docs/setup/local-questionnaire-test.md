# Дэлгэрэнгүй анкет — локал туршилт

Бүгд зөвхөн локал `mongod` дээр ажиллана. Production MongoDB / Render API-д **холбогдохгүй**. `backend/.env`-ийг ачаалахгүйн тулд backend-ийг `tmp-localdb/` хавтсаас (`cwd`) эхлүүлнэ (`tmp-localdb/` нь git-д ордоггүй: `.git/info/exclude`).

Бүх команд `C:/ShogunAI/repos/scm-web` хавтсаас (Git Bash).

## URL ба нэвтрэлт

| Юу | Хаяг |
|---|---|
| Админ | http://localhost:5190/admin |
| Backend API | http://localhost:5000 |
| MongoDB | `mongodb://127.0.0.1:27018/scm_local` |
| Админ нэвтрэх | `qa-admin@local.test` / `LocalQa#2026` |
| Demo хүсэлт | `SCM-2026-DEMO01` (иргэн, НДШ/ЗМС/ID-тай), `SCM-2026-DEMO02` (хуулийн этгээд) |

Нийтийн анкетын холбоос админаас «Дэлгэрэнгүй анкет авах» → «Холбоос үүсгэх» дарахад гарна (`http://localhost:5190/anket/<token>`). Имэйл унтраалттай (`MAIL_ENABLED=false`) тул холбоосыг хуулна.

## Эхлүүлэх

```bash
# 1) MongoDB (порт 27018)
mkdir -p tmp-localdb/data
cd tmp-localdb && /c/Users/Otgonbileg/.cache/mongodb-binaries/mongod-x64-win32-8.2.6.exe --dbpath "C:/ShogunAI/repos/scm-web/tmp-localdb/data" --port 27018 --bind_ip 127.0.0.1 > mongod.log 2>&1 &
cd ..

# 2) Demo өгөгдөл (зөвхөн 127.0.0.1/localhost MONGO_URI-д ажиллана; давтаж ажиллуулж болно)
MONGO_URI=mongodb://127.0.0.1:27018/scm_local node backend/scripts/seedQuestionnaireDemo.js

# 3) Backend (порт 5000). cwd=tmp-localdb тул backend/.env ачаалагдахгүй.
cd tmp-localdb && MONGO_URI=mongodb://127.0.0.1:27018/scm_local JWT_SECRET=local-dev-only-secret PORT=5000 \
  LOAN_TASKS_ENABLED=true MAIL_ENABLED=false QUESTIONNAIRE_BASE_URL=http://localhost:5190/anket ADMIN_APP_URL=http://localhost:5190/admin \
  node ../backend/server.js > backend.log 2>&1 &
cd ..

# 4) Frontend (порт 5190; 5186 хэрэглэгчийн Vite — хүрэхгүй)
cd frontend && VITE_API_URL=http://localhost:5000 npm run dev -- --port 5190 --strictPort --host localhost > ../tmp-localdb/frontend.log 2>&1 &
```

## Холбоосын суурь хаяг (QUESTIONNAIRE_BASE_URL)

Анкетын холбоос `QUESTIONNAIRE_BASE_URL/<token>` хэлбэртэй. Локалд `http://localhost:5190/anket` гэж тавина (дээрх команд). Тохируулаагүй бол үргэлж `https://www.scm.mn/anket` (`ADMIN_APP_URL`-аас гаргахгүй) гарч, `NODE_ENV!=production` үед backend log-д анхааруулга бичнэ. **Production-д** `QUESTIONNAIRE_BASE_URL=https://www.scm.mn/anket` (эсвэл анхдагч) байх ёстой.

## Зогсоох / дахин эхлүүлэх

Порт бүрээр нь зөвхөн өөрийн процессыг зогсооно (5186-д хүрэхгүй):

```bash
for p in 5190 5000 27018; do PID=$(netstat -ano | grep ":$p " | grep LISTENING | awk '{print $5}' | head -1); [ -n "$PID" ] && taskkill //PID $PID //F; done
```

Дараа нь дээрх «Эхлүүлэх» 1, 3, 4-р алхмыг давтана (өгөгдөл `tmp-localdb/data`-д хадгалагдана).

## Шалгах хүрээ

1. Админаар нэвтэрч `SCM-2026-DEMO01` нээх → «Дэлгэрэнгүй анкет авах» → төрөл, урьдчилан бөглөх тоо → «Холбоос үүсгэх» → «Хуулах».
2. Холбоосыг шинэ цонхонд нээх (390px mobile ч болно) → засаж, баталгаажуулалт чагтлаад илгээх.
3. Дахин нээхэд «Илгээгдсэн». Админд хүсэлтийн «Дэлгэрэнгүй анкет» хэсэгт хариулт, түүхэнд бичлэг гарна.

## Нэмэлт шалгах хүрээ

4. Хүсэлтийн «Дэлгэрэнгүй анкет» хэсгээс «Урьдчилан бөглөсөн анкет харах» → Иргэн/Хуулийн этгээд сэлгэж бүтэн анкетыг унших (холбоос үүсэхгүй); «Харилцагчаас анкет авах» дарж илгээнэ.
5. `SCM-2026-DEMO02` (байгууллага): хувьцаа эзэмшигч, ТУЗ, нягтлан, санхүүгийн үзүүлэлт, ЗМС зээл бүгд урьдчилан бөглөгдсөн; DEMO01-д ЗМС скоринг, одоогийн ажлын газар.
6. Нийтийн хүсэлт (`http://localhost:5190/loan-request?product=biz_loan`) → «Байгууллага» сонгож 3-р алхамд байгууллагын 4 заавал баримт гарна. **Файл илгээх (Cloudinary) локалд тохируулаагүй** тул амжилттай илгээлт хийгдэхгүй; заавал баримтын шалгалт (UI + `/api/loans/quick` 400) ажиллана. AI унших (OPENAI_API_KEY) локалд идэвхгүй — seed нь AI-ийн уншсан үр дүнг шууд бичнэ.

## Автомат шалгалт

```bash
node --check backend/server.js
node --test backend/loanQuestionnaire.test.js backend/loanTasks.test.js backend/loanTasks.review.test.js backend/loanIntake.test.js backend/safetyNotices.test.js backend/zentroFacebook.test.js shared/heroSliderConfig.test.js
npm --prefix frontend run build
```

## Ажилтны хяналтын шалгах хүрээ (засах / баталгаажуулах / хэвлэх)

1. Анкет ирсэн хүсэлтийг нээх → ногоон «Анкет ирсэн» → нээх → «Засах» → талбар солиод хадгалах (түүхэнд `Ажилтан анкетыг зассан`).
2. «Баталгаажуулах» → «Анкет баталгаажсан ✓»; «Хэвлэх» идэвхжинэ → анхааруулга → «Ойлголоо, хэвлэх» (popup зөвшөөрнө; түүхэнд «Анкет хэвлэсэн»).
3. Менежер «Засварлахаар нээх» → дахин засаж болно. Анкетгүй хүсэлтэд улаан «Дэлгэрэнгүй анкет авах».
