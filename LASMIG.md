# Pluggvän – så får du in appen i telefonen

Appen hette tidigare PsykQuiz. Repot, webbadressen och `appId` har kvar det gamla namnet.

Appen är en webbsida (mappen `www/`) som visas i en Android-app. Sidan ligger på Cloudflare,
så när du ändrar något i `www/` och pushar till GitHub syns ändringen i appen nästa gång den öppnas.
Utan nät visar appen den version som byggdes in i APK-filen.

## Var allt ligger

- Repo: https://github.com/PeterJMeisel/psykquiz
- Appens webbsida: https://pluggvan.josef-meisel.workers.dev/ (tidigare https://peterjmeisel.github.io/psykquiz/)

## Cloudflare (server och ny adress)

Appen flyttas från GitHub Pages till en Cloudflare Worker som heter `pluggvan` (`wrangler.jsonc`). Cloudflare är
kopplat till repot och publicerar vid varje push till main. Workern visar `www/` och har en egen server i `server/`
för AI-rättning, Fråga AI och Tala in. Den delar inget med Kalipra utom kontona hos Anthropic och Deepgram.

- **Nycklar:** `ANTHROPIC_API_KEY` och `DEEPGRAM_API_KEY` ligger som hemligheter i Cloudflare
  (Workers & Pages → pluggvan → Settings → Variables and Secrets). Skriv dem aldrig i repot.
- **AI-koden:** bara dess hash finns i `server/api.js` (`KOD_HASH`).
- **Tak per dygn:** 500 000 tokens och 40 minuter tal (`MAX_TOKENS_DAY`, `MAX_SECONDS_DAY`).
- **Testa:** `npm test`, eller `npm run dev` för att köra hela appen lokalt.

Appar som installerades före flytten visar fortfarande GitHub Pages, och där går AI:n via Kalipra. Gör inte repot
privat innan den nya APK:n är installerad, eftersom GitHub Pages då slutar fungera.

## Installera på telefonen

1. Repot → Actions → **Bygg APK** → senaste lyckade körningen → längst ner under **Artifacts**: ladda ner **Pluggvan-apk** (en zip).
2. Packa upp zip-filen. Inuti ligger `app-debug.apk`.
3. Flytta filen till telefonen (mejl, Google Drive, USB) och öppna den.
4. Telefonen frågar om du vill tillåta installation från den källan: tillåt.

## Uppdatera

- **Frågor eller utseende:** ändra filer i `www/` och pusha. Klart, ingen ny APK behövs.
- **Nytt kapitel:** lägg filen i `www/questions/` (t.ex. `kapitel02.json`) och lägg till en rad i
  `www/questions/index.json`.
- **Ny APK** behövs bara om du ändrar `capacitor.config.json` (t.ex. appnamn eller adress)
  eller ikonen (`resources/android/`). Se "Om signeringen" innan du installerar den.

## Format för ett kapitel

```json
{ "chapter": 2, "title": "...", "questions": [
  { "id": "k2-01", "q": "Frågan", "options": ["A", "B", "C", "D"], "answer": 0,
    "explanation": "Kort förklaring som visas direkt efter svaret",
    "details": "Längre förklaring som visas under Mer info" }
] }
```

`answer` är numret på rätt alternativ räknat från 0. Appen blandar ordningen på både frågor och svar.
`id` ska vara unikt och aldrig ändras, eftersom statistiken (viktningen) och feedbacken knyts till det.
Byt därför inte id när du rättar en fråga, och återanvänd inte ett id för en ny fråga.

## Viktning

Varje fråga har en nivå 0–5 i telefonen. Rätt svar höjer nivån ett steg, fel svar sänker den två.
Chansen att frågan väljs halveras för varje nivå, så en fråga man kan bra kommer upp mer sällan.

Seminariesvar får 0–100 poäng av AI:n, som utgår från bedömningspunkterna och väger in hur rätt och väl förklarat
svaret är (instruktionen `RATTA` i `server/api.js`). Över 50 är godkänt, över 70 väl godkänt och över 90 mycket väl godkänt. Frågorna viktas på
samma sätt som quizfrågorna: väl godkänt eller bättre höjer nivån, underkänt sänker den och godkänt ändrar inget. Bara den första rättningen i varje omgång räknas.

## Feedback

Efter varje svar finns knappen "Ge feedback". Feedbacken sparas i telefonen och kan skickas som ett
ärende (issue) med etiketten `feedback` i det här repot. Under "Min feedback" på startsidan går den
också att kopiera. Ärendena används sedan för att rätta frågorna i `www/questions/`.

## Om signeringen

Varje APK-bygge signeras med en ny nyckel. Om du någon gång bygger en ny APK måste du därför
avinstallera den gamla appen först, och då försvinner din sparade statistik. Det behövs bara om du
ändrar `capacitor.config.json` eller ikonen. Kopiera därför säkerhetskopian under Inställningar först.

## Regler för frågorna (från feedback)

- Använd aldrig bara ett namn eller årtal, varken i frågor eller svarsalternativ. Namn och årtal ska alltid
  kopplas till ett begrepp, en teori eller en modell, t.ex. "behaviorismen (Watson)".
- Mer info ska ha tydliga exempel där det går.
- Feedback där det står att den gäller alla frågor tillämpas på alla frågor, inte bara den den skrevs på.
