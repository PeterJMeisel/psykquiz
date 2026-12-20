# PsykQuiz – så får du in appen i telefonen

Appen är en webbsida (mappen `www/`) som visas i en Android-app. Sidan ligger på GitHub Pages,
så när du ändrar något i `www/` och pushar till GitHub syns ändringen i appen nästa gång den öppnas.
Utan nät visar appen den version som byggdes in i APK-filen.

## Var allt ligger

- Repo: https://github.com/PeterJMeisel/psykquiz
- Appens webbsida: https://peterjmeisel.github.io/psykquiz/

## Installera på telefonen

1. Repot → Actions → **Bygg APK** → senaste lyckade körningen → längst ner under **Artifacts**: ladda ner **PsykQuiz-apk** (en zip).
2. Packa upp zip-filen. Inuti ligger `app-debug.apk`.
3. Flytta filen till telefonen (mejl, Google Drive, USB) och öppna den.
4. Telefonen frågar om du vill tillåta installation från den källan: tillåt.

## Uppdatera

- **Frågor eller utseende:** ändra filer i `www/` och pusha. Klart, ingen ny APK behövs.
- **Nytt kapitel:** lägg filen i `www/questions/` (t.ex. `kapitel02.json`) och lägg till en rad i
  `www/questions/index.json`.
- **Ny APK** behövs bara om du ändrar `capacitor.config.json` (t.ex. appnamn eller adress).
  Den installeras ovanpå den gamla.

## Format för ett kapitel

```json
{ "chapter": 2, "title": "...", "questions": [
  { "q": "Frågan", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "Varför" }
] }
```

`answer` är numret på rätt alternativ räknat från 0. Appen blandar ordningen på både frågor och svar.

## Om signeringen

Varje APK-bygge signeras med en ny nyckel. Om du någon gång bygger en ny APK måste du därför
avinstallera den gamla appen först, och då försvinner din sparade statistik. Det behövs bara om du
ändrar `capacitor.config.json`.
