# Frontlinje multiplayer, första versionen – inbjudna spelare

Utkast 2026-12-22, väntar på användarens godkännande. Bygger på master 2f81f35 (etapp 1–4 klara).

## Varför

Användaren vill på sikt köra Frontlinje som massivt flerspelarspel med upp till 100 spelare. Första steget är en match för en grupp inbjudna vänner: spelet går dygnet runt på en server, man loggar in när man vill, ger order, och matchen avgörs efter ungefär tio dygn. Den som vinner ska vara **landet (eller alliansen) som mår bäst generellt** – styrka, utbyggnad, arméer och moral – inte bara den som erövrat mest.

## Mål

- En egen spelserver som kör **samma spelregler som i dag** (`src/sim`) och samma datorspelare (`src/ai`). Användarens val.
- Skaparen gör en match och får en inbjudningslänk. Den som öppnar länken väljer namn och ett ledigt land. Inget lösenord.
- Klockan går hela dygnet: **1 speldag ≈ 3 timmar**, matchen varar **högst 80 speldagar** (≈ 10 dygn). Användarens ord: "en dag kanske är 3h och en match håller på upp till 80 speldagar".
- Länder utan spelare styrs av datorn. En spelare som varit borta länge får sitt land skött av datorn tills hen kommer tillbaka.
- Ett **poängsystem på totalt 3000 poäng** per land (användarens): sex delar à 500 med **fasta mål per del** (användarens val).
- **Vinst:** ensam spelare på **800** poäng, allians på **1500** poäng oavsett antal medlemmar; alliansens poäng är **summan** av medlemmarnas; **högst 4 medlemmar** i en allians (allt användarens).
- **Notiser i webbläsaren eller mobilen** vid viktiga händelser (användarens val).
- Allt man ser i realtid: ändringar syns hos alla utan att ladda om sidan.

## Icke-mål (den här versionen)

- Betalning, premiumkonto, öppen lobby/matchmaking, moderering, konton med lösenord eller e-post.
- Spioner och kontraspionage (användaren vill ha det: "Man skall även kunna skicka spioner och ha ett counter espionage system."). Blir en egen etapp med egen design direkt efter denna; användaren svarade "ok, kör" på det förslaget.
- Chatt mellan spelare (diplomatin sker via förslagen som finns i dag). Se öppna frågor.
- Flera servrar, lastbalansering. En server räcker för ett fåtal samtidiga matcher med upp till 100 spelare var.
- Att ändra spelreglerna för krig, ekonomi, diplomati och statsstyre, utöver det som står här.

## Antimål (misslyckat även om det fungerar)

- En spelare kan se något hen inte ska se (andras förråd, andras arméer utanför synhåll) eller ge order åt ett annat land.
- Matchen tappas eller spolas tillbaka när servern startas om.
- Ett litet land vinner utan att växa, eller ett stort land vinner redan dag 1.
- Notiser som väcker folk varje kvart.

## Vägval

1. **Egen spelserver med samma spelregler (vald).** Node-server i TypeScript som importerar `src/sim` och `src/ai` direkt, WebSocket till varje spelare, matchen sparad i en databasfil. Återanvänder allt, går att köra lokalt, billig. Nackdel: någon driver servern.
2. Molntjänst med en "låda" per match (t.ex. Cloudflare Durable Objects). Ingen server att sköta, men låser till en leverantör, svårare att testa lokalt, gränser för beräkningstid.
3. Färdig realtidsdatabas (Supabase/Firebase) med schemalagd funktion per steg. Svårt att dölja andras data, spelreglerna passar dåligt som korta funktioner. Sämst.

Användaren valde 1: "en egen spelserver med samma spelregler".

## Hur det fungerar för spelaren

```
Startsida ── [Skapa match] ── namn på matchen, ditt namn, ditt land ──► Väntrum
                                                                          │  Inbjudningslänk: https://…/m/K7Q2ZP  [Kopiera]
                                                                          │  Spelare: Alla (Sverige), Bo (Brasilien)
                                                                          │  [Starta matchen]  (bara skaparen)
Inbjudningslänk ── ditt namn, välj ledigt land på kartan ──► Väntrum eller direkt in i matchen
```

- **Identitet:** när man går med skapar servern en hemlig nyckel (128 bitar, slumpad) som sparas i webbläsaren. Spelaren får också en **personlig länk** ("Fortsätt på en annan enhet") där nyckeln ligger efter `#`, så att den aldrig skickas i en adress till servern eller syns i serverloggar; sidan läser den och skickar den över WebSocket. Den som har nyckeln styr landet.
- **Gå med:** den som har inbjudningslänken kan gå med fram till **speldag 20**, och tar då över ett levande land som datorn styrt. Högst 100 spelare per match. Ett land kan bara ha en spelare.
- **Start:** skaparen trycker Starta. Innan dess står klockan still.
- **Klockan:** ett steg (10 spelminuter) var **75:e sekund**, 144 steg per speldag = 3 timmar. Paus- och fartknapparna försvinner i en match. Menyraden visar t.ex. "Dag 12, 14:30 · ny dag om 1 h 20 min · dag 80 är slutet".
- **Order** ges precis som i dag. De gäller direkt (mellan två steg) och syns för alla vid nästa uppdatering.
- **Borta:** har en spelare inte varit inne på **24 timmar** (8 speldagar) sköter datorn landet med samma datorspelare som i dag. När spelaren kommer tillbaka får hen landet direkt igen och ser en kort sammanfattning: "Medan du var borta: …" (händelserna sedan senaste besöket). *Min rekommendation, användaren har inte sagt emot.*
- **Utslagen:** en spelare vars land slås ut får före speldag 20 välja ett annat datorstyrt land; därefter kan hen bara titta på (*mitt beslut*).
- **Poängtavla:** en ny flik visar alla länders och alliansers poäng, de sex delarna för det egna landet, och hur långt det är kvar till 800 eller 1500.
- **Slut:** när någon vinner, eller dag 80 nås, stannar klockan och alla ser resultatet. Matchen finns kvar att titta på i 7 dygn.

## Poäng

Räknas för varje levande land en gång per speldag (vid dagsskiftet) och visas för alla. Varje del ger 0–500 heltalspoäng, i proportion till ett fast mål och aldrig över 500. Totalt högst 3000.

Världen har 506 provinser och 175 länder; det största landet börjar med 15 provinser. Ett **"fullt land"** är 10 % av världens provinser: `M = ceil(provinser × 10 / 100)` = 51. Målen bygger på M så att små länder inte kan nå höga poäng utan att växa.

| Del | Mäter | Fulla 500 vid |
|---|---|---|
| Land | egna provinser | M provinser |
| Utbyggnad | färdiga byggnader i egna provinser | 2 × M byggnader (102) |
| Armé | egna enheter (`unitCount` summerat) | 400 enheter |
| Moral | summan av moral i egna provinser | M × 80 (moraltaket är 80) |
| Styre | (stabilitet − missnöje), minst 0, gånger storlek | stabilitet − missnöje = 100 och minst M provinser |
| Ekonomi | pengar in i skattkistan per dag (`project(...).net`) | 500 per dag |

Exakt: `del = min(500, floor(500 × värde / mål))`, och för Styre `min(500, floor(500 × max(0, stab − miss) / 100 × min(1, provinser / M)))`.

**Ändring mot det jag först föreslog användaren (mitt beslut, ska tas upp vid överlämning):** jag sa "snitt 3 byggnader per provins", "snittmoral 100" och styre utan storlek. Två saker gör det fel: moraltaket i spelet är 80 och alla börjar på 80, och snittvärden gör att ett land med en provins får full Utbyggnad, Moral och Styre och kan nå 800 utan att växa. Därför räknas Utbyggnad, Moral och Styre mot ett fullt land, som tabellen visar. Det ligger i linje med användarens mål ("landet som mår bäst generellt till både styrka, utbyggnad, armeer och moral").

Vid start har det största landet ungefär 450 poäng; ingen vinner dag 1.

**Målen ska provas.** Planen innehåller en körning med bara datorspelare på världskartan i 80 dagar (några frön). Målen räknas som justerbara konstanter; de ändras om ingen kommer i närheten av 800 eller om någon når dit före dag 20. Eftersom bara spelare kan vinna mäter körningen vilka poäng de bästa datorländerna når och när; resultatet redovisas för användaren.

## Vinst

- **Ensam:** ett land med minst **800** poäng vid dagsskiftet vinner.
- **Allians:** en grupp på **2–4 länder där alla är allierade med alla** (relationen `alliance` mellan varje par) och vars summa är minst **1500** vinner tillsammans.
- **Högst 4 medlemmar:** ett land kan ha högst **3 allianspartner**. Ett förslag eller svar som skulle ge en fjärde nekas ("Ni kan ha högst tre allierade."). Det gör att varje allians har högst 4 medlemmar.
- Ett land kan vara med i flera grupper som uppfyller villkoret (A–B och A–C utan B–C). Vid kontrollen gäller varje grupp för sig; vinner flera samtidigt vinner den med högst andel av sin gräns.
- **Dag 80 utan vinnare:** den (land eller grupp) som har högst andel av sin gräns (poäng / 800 eller summa / 1500) vinner. Varje land räknas i sitt bästa alternativ. *Mitt beslut, användaren sa inte emot.*
- **Lika:** flest egna provinser (för en allians: summan) vinner; därefter lägst lands-id. *Mitt beslut, användaren sa inte emot.*
- **Bara spelare kan vinna** (användaren: "Bara spelare kan vinna"). Ett land med spelare kan vinna ensamt; en alliansgrupp kan vinna om minst en medlem har en spelare, och datorländer i gruppen bidrar med sina poäng. Ett datorland eller en grupp av bara datorländer kan aldrig vinna, och räknas inte heller vid dag 80. Ett land som datorn sköter för att spelaren är borta räknas som spelarens.
- Regeln om 60 % av provinserna gäller **inte** i matcher. Enspelarspelet är oförändrat och behåller den. Simuleringen får ett vinstsätt per spel: `'conquest'` (som i dag) eller `'score'`.

## Notiser

- Spelaren tillåter notiser en gång (knapp i spelet). Webbläsarens push-notiser (Web Push med VAPID-nycklar, service worker) – fungerar även när sidan är stängd. På iPhone krävs att sidan lagts till på hemskärmen; spelet visar en kort hjälptext om det.
- Notis vid: krig förklarat mot dig, fiendearmé går in i eller strider i din provins, du förlorar en provins, nytt förslag till dig, avtal med dig bryts, en allierad blir anfallen, någon är nära vinst (≥ 90 % av sin gräns, en gång per land/grupp), matchen är slut, datorn har tagit över ditt land.
- Inga notiser till den som har spelet öppet just då.
- Högst en notis av samma slag per spelare och **30 minuter**; flera händelser slås ihop ("3 provinser anfallna").

## Dagstidningen

Användaren: "En dagstidning skall lämnas ut varje dag med nyheter, vilka som är i krig med varandra, vem/vilka som leder osv".

- En ny tidning vid varje dagsskifte (alltså var tredje timme, 8 per dygn). Den gemensam för alla i matchen och bygger bara på det alla får veta (offentliga händelser och poäng), aldrig på hemligheter.
- Innehåll: förstasidans rubrik (dagens största händelse, t.ex. ett land utslaget eller en ny allians), nyheter från dagen (krigsförklaringar, fred, avtal, brutna avtal, erövrade provinser i sammandrag, uppror), **vilka som är i krig med vilka**, **ledartavla** (de 5 bästa länderna och de 3 bästa alliansgrupperna med poäng och andel av sin gräns), och dagens största klättrare och fall, samt **vilka som har bäst resurser** (användaren: "Vilka som har bäst resurser."): topp 5 efter samlat förråd (alla råvaror och pengar) och topp 5 efter inkomst per dag. Förråd är annars hemligt för andra, så tidningen visar bara placeringen, inte siffrorna (*mitt beslut*).
- Texten skapas av fasta mallar på svenska ("Krig! Brasilien förklarar Argentina krig"), inget AI-skrivande.
- Tidningen öppnas av sig själv första gången spelaren kommer in efter ett dagsskifte, och tidigare nummer kan bläddras i. Den ger ingen notis (8 notiser om dagen vore för många).
- **Vad som är offentligt (mitt beslut):** tidningen och poängtavlan får avsiktligt visa sådant som `viewFor` annars döljer: varje lands totala poäng och delpoäng, antal provinser erövrade och förlorade per land under dagen, uppror per land, och resursplaceringar (utan siffror). Övrigt hemligt (förråd i siffror, arméer utanför synhåll, förslag mellan andra) förblir hemligt. Testerna för att inget läcker tillåter exakt dessa undantag.
- Tidningen sparas med matchen; gamla nummer finns kvar till matchen är borttagen.

## Server och teknik

- `server/` i samma repo: Node (version 24 finns på maskinen) och TypeScript, importerar `src/sim` och `src/ai`. WebSocket för spelet, enkel HTTP för att skapa och gå med i matcher och för push-prenumerationer. Serverns kod och spelets kod byggs och testas med samma verktyg (Vitest).
- **En process kör alla matcher.** Varje match är ett objekt som äger sitt `GameState`; ett steg var 75:e sekund drivs av serverns klocka. Datorspelarna anropas som i `GameLoop.runStep` i dag, för alla länder utan aktiv spelare.
- **Order:** klienten skickar en `Order`; servern skriver alltid över `nation` med spelarens eget land innan `applyOrder`, svarar med `OrderResult`.
- **Det spelaren ser:** bara `viewFor(state, spelarensLand)`. Kartans fasta delar (polygoner, grannar, namn) finns redan i klienten via `worldData.json` och skickas inte. Servern skickar en ny vy efter varje steg och direkt efter spelarens egen order; vyn bantas till det som ändras (ägare, moral, byggnader, arméer, nationer, händelser, poäng).
- **Sparning:** SQLite-fil. Hela matchens tillstånd sparas efter varje steg (via befintliga `serialize`/`deserialize` med sin kontroll), plus spelare, nycklar (som hash), push-prenumerationer och senaste besök. Vid omstart läses alla pågående matcher in.
- **Servern nere:** klockan står still medan servern är nere; matchen fortsätter där den var och slutet skjuts fram lika mycket. Ingen ikappkörning.
- **Klienten:** samma React-gränssnitt. Ett lager som i dag är `GameLoop` byts mot en "matchkoppling" som tar emot vyer och skickar order; enspelarläget finns kvar som i dag. Nytt: startsida med Skapa/Gå med, väntrum, poängflik, "Medan du var borta", notisknapp, klocka utan fartknappar.
- **Ute på internet redan i första versionen** (användaren svarade ja): servern läggs ut hos en molntjänst med egen adress och https (krävs för notiser i mobilen och på iPhone via hemskärmen), databasfilen på en lagringsvolym som överlever omstarter, och en säkerhetskopia av databasen minst en gång per dygn. Inbjudningslänkar använder den riktiga adressen. Vilken tjänst väljs i planen; användaren skapar själv kontot och står för kostnaden (troligen några tior i månaden). Det ska också gå att köra allt på den egna datorn med `npm run server` och spela med flera webbläsarfönster.

## Lämnat åt byggaren

- Bibliotek för WebSocket, SQLite och Web Push, och exakt meddelandeformat.
- Hur vyn bantas (diff mot förra eller bara dynamiska fält), så länge en spelare aldrig får data utanför sin `viewFor`.
- Utseendet på de nya skärmarna, i samma pergamentstil som etapp 4.
- Hur målen justeras efter provkörningen (inom ramen ovan).
- Gränser för missbruk som behövs ändå (storlek på meddelanden, antal order per sekund).

## Öppna frågor

Inga. Byggarens kontroll är gjord och användarens svar är inskrivna.
