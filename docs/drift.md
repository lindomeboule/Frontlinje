# Frontlinje - drift och underhåll

## Köra lokalt

Utveckling (två terminaler):

```
npm run server   # spelservern på http://localhost:8787
npm run dev      # Vite med hot reload
```

Som i produktion (servern levererar det byggda klientpaketet i `dist/`):

```
npm run build
npm run server   # öppna http://localhost:8787
```

Servern serverar `dist/` automatiskt om `dist/index.html` finns.

## Miljövariabler

| Variabel | Standard | Betydelse |
| --- | --- | --- |
| `PORT` | `8787` | Port servern lyssnar på (Railway sätter den själv) |
| `FRONTLINJE_DB` | `./frontlinje.db` | Sökväg till SQLite-filen. På Railway: `/data/frontlinje.db` |
| `FRONTLINJE_STEP_MS` | `75000` | Verklig tid per spelsteg i ms för matcher utan egen takt (skapade innan takten kunde väljas; en speldag ≈ 3 h). Nya matcher har takten sparad: 1, 4 eller 8 h per speldag. Sätt lågt (t.ex. `500`) för att testa |
| `VAPID_PUBLIC_KEY` | (tom) | Publik nyckel för pushnotiser |
| `VAPID_PRIVATE_KEY` | (tom) | Privat nyckel för pushnotiser |
| `VAPID_SUBJECT` | (tom) | Kontakt för pushtjänsten, t.ex. `mailto:du@example.com` |
| `RESEND_API_KEY` | (tom) | Nyckel från Resend för mejl om glömt lösenord. Checkas aldrig in |
| `MAIL_FROM` | (tom) | Avsändare på en domän som är godkänd hos Resend, t.ex. `Frontlinje <no-reply@example.com>` |
| `SITE_URL` | (tom) | Sidans egen adress, t.ex. `https://spel.example.com`; används i länken i mejlet |

Pushnotiser är avstängda om inte alla tre `VAPID_*` är satta. Spelet fungerar ändå.

Mejl om glömt lösenord är avstängt om inte `RESEND_API_KEY`, `MAIL_FROM` och `SITE_URL` alla är satta. Konton och
inloggning fungerar ändå, men den som glömt sitt lösenord kan då inte byta det själv.

Konton som inte har använts på två år tas bort, en månad efter en varning per mejl. Den som är med i ett spel eller har ett
medlemskap räknas som aktiv. Utan mejl skickas ingen varning, och då tas inte heller några konton bort.

Databasen innehåller spelarnas mejladresser, och det gör säkerhetskopiorna också. Lösenord sparas bara som scrypt-hashar.
Ett borttaget konto finns kvar i serverns egna kopior i upp till sju dagar och i Railways kopior i upp till 27 dagar.

## Skapa VAPID-nycklar

```
npm run vapid
```

Kommandot skriver ut en publik och en privat nyckel. Lägg dem i miljövariablerna
`VAPID_PUBLIC_KEY` och `VAPID_PRIVATE_KEY` hos värden. **Checka aldrig in nycklarna**
i git och lägg dem inte i någon fil i repot. Byter du nycklar måste spelarna slå på
notiser igen.

## Driftsätta på Railway

1. Skapa ett Railway-konto och ett projekt.
2. Lägg till en tjänst från repot. Railway hittar `Dockerfile` och bygger den.
3. Lägg till en volym i tjänsten och montera den på `/data`.
4. Sätt variablerna i tjänsten:
   - `FRONTLINJE_DB=/data/frontlinje.db`
   - `VAPID_PUBLIC_KEY` och `VAPID_PRIVATE_KEY` (från `npm run vapid`)
   - `VAPID_SUBJECT=mailto:du@example.com` (byt till en adress du själv väljer)
   - `PORT` behöver du inte sätta, Railway gör det.
5. Under tjänstens Settings > Networking: välj *Generate Domain*. Du får en adress
   som `https://<namn>.up.railway.app` med https. Pushnotiser och
   "lägg till på hemskärmen" kräver https.
6. Öppna adressen, skapa en match och dela länkarna.

Utan volymen försvinner databasen vid varje ny version, så montera den innan
någon börjar spela.

## Säkerhetskopior

Servern skriver en säkerhetskopia per dygn bredvid databasen, som
`<db>.backup-ÅÅÅÅMMDD` (på Railway alltså `/data/frontlinje.db.backup-20261222`).
De sju senaste sparas, äldre tas bort automatiskt. Färdiga matcher städas bort efter 7 dagar.

De kopiorna ligger på samma disk som databasen. Därför gör Railway också egna kopior av hela disken: varje dag (sparas i 6 dagar)
och varje vecka (sparas i 27 dagar). De finns under tjänstens flik *Backups* och återställs därifrån. Servern och disken står i
Amsterdam (`europe-west4-drams3a`) sedan 2026-12-23.

### Återställa en säkerhetskopia

1. Stoppa tjänsten (så att inget skriver till databasen).
2. Kopiera önskad säkerhetskopia över databasfilen, t.ex.
   `cp /data/frontlinje.db.backup-20261222 /data/frontlinje.db`.
   Ta bort eventuella `frontlinje.db-wal` och `frontlinje.db-shm` i samma mapp först.
3. Starta tjänsten. Matcherna fortsätter från det steg som sparades i kopian.

## Det öppna spelet

Servern håller alltid ett eget öppet spel väntande ("Open world" och datum: världskartan, 4×, rättvist, 2 speldagars fred). Det startar när
4 har gått med, eller ett dygn efter den första, och då skapas ett nytt. Har ingen gått med på 3 dagar byts det ut. Gränserna står i
`server/match.ts`, och `ownMatch` i `server/main.ts` stänger av det.

## Publicera en ny version

Railway bygger från grenen `master` sedan 2026-12-23. En push dit kan publiceras direkt, så pusha bara det som ska ut. Första gången
(2026-12-23) startade bygget inte av sig själv. Kontrollera därför alltid att den nya versionen syns, och starta den annars för hand i
Railway (*Deploy Latest Commit*). Sidan är borta några sekunder vid varje ny version. Den nya servern väntar
på att den gamla sparar och lämnar över spelen (`server/handover.ts`), så ingen order som har fått svar går förlorad. Loggen skriver då
"Waiting for the server before this one …" och "A newer server takes over the games". Kraschar en server väntar nästa i 8 sekunder. GitHubs standardgren `main` har bara den första versionen
och används inte.

## Matcher från äldre kartor eller sparversioner

Vid start läser servern in alla pågående matcher. En match vars sparade läge inte
går att läsa (t.ex. för att kartan eller sparformatet ändrats i en ny version)
hoppas över: servern loggar `Match <kod> could not be loaded` och startar ändå.
Den matchen finns kvar i databasen men går inte att spela i den nya versionen.

## Läsa det spelare skriver under "Tell us"

Gå till `/feedback` på sidan och skriv lösenordet. Lösenordet är variabeln `FEEDBACK_KEY` i Railway: hitta på minst 12 tecken, och använd
det inte någon annanstans. Utan variabeln är sidan avstängd, men meddelandena sparas ändå. De ligger kvar i ett halvår (tabellen `feedback`,
högst 5000). Loggen skriver bara "Feedback … was written", aldrig vad det stod.

## Anmälda brev

Spelare kan anmäla ett brev de har fått. Serverns logg skriver då "letter … was reported". Själva brevet ligger i tabellen
`letter_reports` i databasen i 90 dagar och syns inte i loggen. Så här läser du de senaste (kör i en konsol på servern):

    node -e "const {DatabaseSync}=require('node:sqlite');console.table(new DatabaseSync('/data/frontlinje.db',{readOnly:true}).prepare('SELECT code, text, datetime(reported/1000,\'unixepoch\') AS reported FROM letter_reports ORDER BY reported DESC LIMIT 20').all())"

Meddelanden i alliansens eller lagets samtal ligger på samma sätt i `talk_reports` (loggen skriver "message … among allies was reported"). Byt
`letter_reports` mot `talk_reports` i kommandot för att läsa dem.
