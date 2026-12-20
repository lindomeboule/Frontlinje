# Frontlinje – design

Arbetsnamn: **Frontlinje**. Datum: 2026-12-20.

## Avsikt

Ett eget strategispel i samma genre som de långsamma webbläsarspelen om
stormaktskrig i början av 1900-talet: en provinskarta, resurser, arméer
som tar tid på sig att förflytta sig, och diplomati. Spelet är ett
original. Namn, karta, nationer, grafik och texter är egna och lånar
inget från något befintligt spel.

Först ska det gå att spela ensam mot datorn i webbläsaren. När det
fungerar ska samma spel kunna köras online med upp till 100 mänskliga
spelare i en och samma match.

## Mål

- En spelbar match mot datorstyrda nationer, i webbläsaren, utan server
  och utan konto.
- Tiden går i realtid men kan pausas och snabbspolas, så att en match
  går att spela klart på en kväll.
- Spelreglerna ska kunna flyttas till en server utan omskrivning.
- Kartan ska fungera lika bra med 6 nationer som med 100.

## Icke-mål (nu)

- Server, konton, chatt och matchmaking. Det får en egen design när
  enspelarläget fungerar.
- Mobilanpassning. Skrivbordswebbläsare räcker.
- Ljud, musik och animerade strider.
- Betalfunktioner av något slag.

## Anti-mål

- Spelregler som beror på webbläsaren, klockan på datorn eller
  slumptal utan frö. Då går de inte att köra på en server.
- En handritad karta med fast antal nationer. Då går det inte att
  skala till 100 spelare.
- Något som efterliknar ett befintligt spels namn, karta eller utseende.

## Angreppssätt

1. **Spelregler som fristående kärna, webbläsaren ritar bara (valt).**
   All spellogik ligger i en ren TypeScript-modul utan beroenden till
   webbläsaren. Den tar ett speltillstånd och en lista order och ger
   ett nytt tillstånd. Gränssnittet läser tillståndet och skickar order.
   Samma modul kan senare köras i Node på en server. Kostnad: lite mer
   disciplin från början.
2. **Server från dag ett.** Ger multiplayer direkt, men kräver drift,
   inloggning och nätverkskod innan det ens finns ett spel att testa.
   Fel ordning när spelreglerna inte är utprovade.
3. **Allt i gränssnittskoden.** Snabbast till första bilden, men måste
   skrivas om helt för multiplayer. Går emot huvudkravet.

Alexander valde att börja mot datorn och bygga för multiplayer senare.
Valet av TypeScript, SVG och genererad karta är mina (Claudes) förslag.

## Arkitektur

```
src/
  sim/      spelregler. Ren TypeScript, inga webbläsar-API:er.
  ai/       datormotståndare. Läser en nations vy, ger order.
  ui/       karta, paneler, inmatning. Enda delen som rör DOM.
  app/      spelloop, klocka, spara/ladda.
```

Regler som gäller `sim/` och `ai/`:

- **Deterministiskt.** Samma starttillstånd, samma frö och samma order
  ger exakt samma resultat. Slump kommer från en frösatt generator som
  ligger i speltillståndet. Ingen `Math.random`, ingen `Date.now`.
- **Fasta tidssteg.** Ett steg är 10 spelminuter. Loopen i `app/`
  bestämmer hur många steg som körs per verklig sekund.
- **Allt en spelare gör är en order.** En order är ett litet
  dataobjekt (nation, typ, parametrar). `sim` kontrollerar att ordern
  är tillåten för den nationen och avvisar den annars. Gränssnittet
  ändrar aldrig tillståndet direkt. Datorn spelar genom samma order.
- **Tillståndet är ren data** som går att göra om till JSON. Det
  används för sparade spel nu och för att skicka till klienter senare.
- **Vy per nation.** Gränssnitt och AI läser tillståndet genom
  `viewFor(state, nationId)`, som bara innehåller det nationen ser
  (egna och angränsande provinser, egna arméer, fiender inom syn­håll).
  På en server blir det filtret som hindrar fusk.
- **Heltal** för resurser, styrka och avstånd, så att resultatet blir
  likadant på alla maskiner.

Teknik: TypeScript, Vite för bygge, Vitest för tester, SVG för kartan.
Inget ramverk för gränssnittet i första versionen.

## Kartan

Kartan genereras från ett frö och två tal: antal nationer och
provinser per nation (förvalt 6 × 7 = 42 provinser; 100 × 6 = 600 ska
fungera). Metod: slumpade punkter på en landmassa, Voronoi-celler som
provinser, grannskap från delade kanter. Varje provins har:

- namn (från genererade namnlistor), mittpunkt och kontur
- grannar, med avstånd i kilometer
- terräng: slätt, skog, berg eller kust
- en resurs den producerar
- ägare, moral 0–100, byggnader

Nationer placeras ut med jämnt avstånd och får sammanhängande områden
kring en huvudstad. Havet är inte spelbart i första versionen.

## Spelets gång

**Tid.** Klockan kan stå på paus, 1×, 10×, 60×, 600× och 3600×. En armé rör
sig i en hastighet per enhetstyp och tar den långsammaste enhetens fart.

**Arméer.** En armé står i en provins eller är på väg längs en väg
mellan två grannprovinser. Order: flytta till provins (kortaste väg
räknas ut), slå ihop, dela, stanna.

**Strid.** När arméer från nationer i krig möts i samma provins eller
på samma väg utkämpas en stridsomgång per spel­timme. Varje sida gör
skada efter sin totala styrka, justerad för terräng, fästning, moral
och en liten slumpfaktor. Skadan fördelas över motståndarens enheter.
En armé utan enheter tas bort.

**Erövring.** En armé som står ensam i en fientlig provinshuvudstad tar
över provinsen. Moralen där börjar lågt.

**Seger.** Den nation som först äger 60 % av provinserna vinner. En
nation utan provinser är utslagen.

## Etapper

Varje etapp ska gå att spela när den är klar.

**Etapp 1 – krig.** Genererad karta, arméer, förflyttning, strid,
erövring, seger, spara/ladda. Varje huvudstad ger ett infanteri per
speldygn som tillfällig ersättning för ekonomin. En enkel
datormotståndare som försvarar huvudstaden och anfaller svagaste
granne. Alla är i krig med alla.

**Etapp 2 – ekonomi.** Fem resurser (mat, virke, järn, kol, olja) och
pengar. Provinser producerar, enheter och byggnader förbrukar. Brist
sänker moralen, låg moral sänker produktionen och kan ge uppror.
Byggnader: kasern, fabrik, fästning, järnväg. Varje byggnad ger
en egen fördel eller låser upp en viss enhetstyp (Alexanders krav). Enheter rekryteras och
kostar resurser: infanteri, kavalleri, artilleri, pansarbil.

**Etapp 3 – diplomati.** Krig, fred, genomfartsrätt och allians
(Alexander: man ska kunna sluta fred och bilda allianser).
Datornationerna håller reda på hur de har behandlats och väljer
därefter. Handel mellan nationer.

**Senare, egen design – multiplayer.** Server som kör `sim`, klienter
som skickar order över WebSocket, konton, matcher som pågår i dagar,
upp till 100 spelare. Hav, hamnar och flotta hör också hit eller till
en egen etapp.

**Premiumkonto (hör till multiplayer).** Alexander vill ha ett
premiumkonto med fördelar som inte är stora. Riktlinje: premium ger
bekvämlighet och utseende, aldrig styrka. Förslag (Claudes): längre
byggkö och orderkö, fler samtidiga matcher, egen flagga och färg,
utökad statistik och repriser, aviseringar, reklamfritt. Aldrig:
snabbare produktion eller marsch, köpta resurser eller enheter, mer
sikt på kartan.

## Vad spelaren ser (etapp 1)

Kartan ska vara tydlig och enkel att förstå (Alexanders krav): tydliga
gränser, namn på provinser, egen nation lätt att känna igen, och en
förklaring av symbolerna.

```
+--------------------------------------------------+-----------+
| Dag 3, 14:20   [paus] [1x] [10x] [60x] [600x]    | Provins   |
+--------------------------------------------------+ Västmark  |
|                                                  | Ägare: du |
|        kartan (zooma, panorera)                  | Moral: 80 |
|        provinser färgade efter ägare             |           |
|        arméer som brickor med antal              | Armé      |
|        streckad linje = planerad marsch          | 12 inf    |
|                                                  | [Flytta]  |
+--------------------------------------------------+ [Dela]    |
| Händelser: Armé framme i Västmark. Strid i ...   |           |
+--------------------------------------------------+-----------+
```

Klick på armé markerar den, klick på provins ger marschorder.

## Tester

`sim` byggs test-först. Viktigast:

- samma frö och samma order ger identiskt tillstånd (determinism)
- kartgeneratorn ger sammanhängande karta för 6 och för 100 nationer
- ogiltiga order avvisas (fel nation, omöjlig väg)
- strid, erövring och segervillkor
- spara och ladda ger samma tillstånd tillbaka

Gränssnittet provas genom att starta spelet och spela.

## Lämnas åt den som bygger

- Exakta tal för hastighet, styrka och skada. Börja med rimliga värden
  i en egen fil så att de är lätta att justera.
- Val av Voronoi-bibliotek eller egen implementation.
- Utseende i detalj: färger, typsnitt, brickornas form.
- Hur datormotståndaren väger sina val inom ramen ovan.
