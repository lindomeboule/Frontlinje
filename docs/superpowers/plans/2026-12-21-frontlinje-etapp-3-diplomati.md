# Frontlinje etapp 3 – diplomati (plan)

**Spec:** docs/superpowers/specs/2026-12-20-frontlinje-design.md (avsnittet Etapp 3) samt upplägget Alexander godkände 2026-12-21.

**Mål:** krig, fred, genomfartsrätt, allians och handel mellan nationer; datornationer som minns hur de behandlats.
Gränssnittet hålls enkelt och funktionellt (Alexander: layout och utseende görs i ett eget pass senare).

## Beslut (siffror i `src/sim/balance.ts`)

- Sparformat `version: 3`. Äldre sparade spel kastas (Nytt spel visas).
- `GameState.relations`: en post per nationspar (a < b): `'war' | 'peace' | 'passage' | 'alliance'`. Alla börjar i fred.
  Genomfartsrätt och allians är ömsesidiga (en relation per par).
- `areAtWar(state, a, b)` blir `relation === 'war'`. Strid, erövring och blockering av marsch följer automatiskt.
- Marsch: en armé får inte gå in i en provins vars ägare den har fred med (genomfartsrätt eller allians krävs). Kontroll i
  `findPath` (via ett tillåtet-filter) och i `moveArmies` om relationen ändrats under marschen (armén stannar vid gränsen).
- Krigsförklaring: order `declareWar`, gäller direkt. Bryter genomfartsrätt/allians mellan de två. Allierade till den
  anfallna dras inte in automatiskt (enklare; de kan förklara krig själva). Arméer som står i den andres land när kriget
  börjar stannar och slåss.
- Förslag: order `propose` med `kind: 'peace' | 'passage' | 'alliance' | 'trade'`. Sparas i `GameState.proposals`
  (id, från, till, kind, ev. byte, giltig till tick). Mottagaren svarar med order `respond` (accept/reject).
  Förslag förfaller efter 2 speldygn. Högst ett öppet förslag per par och sort.
  - fred: bara mellan nationer i krig. Accept → peace.
  - genomfartsrätt: bara i fred. Accept → passage.
  - allians: bara i fred eller genomfartsrätt. Accept → alliance.
  - byte: `{ give: Resource|money, giveAmount, get: Resource|money, getAmount }`, ej i krig. Accept → båda lagren
    ändras om båda fortfarande har råd, annars misslyckas affären (händelse).
- Avsluta avtal: order `cancel` (allians → fred, genomfartsrätt → fred). Räknas som avtalsbrott i minnet.
- Allierade: delar synfält i `viewFor`, kan inte anfalla varandra (fred-regeln), slåss på samma sida i en strid
  (i strid är det `areAtWar` som avgör vem som skadar vem, så det följer av relationerna).
- Seger: en nation vinner när den och dess allierade tillsammans äger 60 % av provinserna. `winner` = den nationen;
  händelse `victory` får även lista de allierade.
- Minne (AI): `GameState.memory[a][b]` = heltal −100..100, vad nation a tycker om b. Ändras av:
  krigsförklaring mot a −40; erövrad provins från a −10; avtalsbrott mot a −30; b i krig mot någon a är i krig med +2
  per dygn; accepterat byte +5; avslaget förslag −2. Drar sig mot 0 med 1 per dygn.
- Vy: egna relationer, egna inkommande/utgående förslag, egen uppfattning om andra (för gränssnittet) – inte andras minne.

## AI (src/ai/diplomacyAi.ts, anropas från decideOrders)

- Svarar på förslag: fred om kriget går dåligt (förlorat provinser senaste 5 dygnen eller fienden starkare) eller
  minne > −20; genomfartsrätt om minne > 10; allians om minne > 30 eller gemensam fiende som är starkast på kartan;
  byte om värdet den får ≥ 110 % av det den ger (enkel värdetabell) och den har råd.
- Förklarar krig mot en svagare granne (styrka < 70 % av egen, inte allierad, minne < 20) högst en gång per 10 dygn,
  bara om den inte redan är i krig med någon starkare.
- Föreslår allians till grannar när någon nation äger > 30 % av kartan och inte är den själv.
- Föreslår fred när den är i krig med någon starkare och förlorar.

## Uppgifter (TDD, en commit per uppgift)

1. Typer, relationer, sparformat v3, `areAtWar` från relationerna, start i fred.
2. Order `declareWar`, `propose`, `respond`, `cancel`, förfall; händelser.
3. Marsch respekterar gränser (findPath-filter, stopp vid ändrad relation).
4. Allierad seger och delat synfält i vyn.
5. Handel.
6. Minne och dygnsdrift.
7. AI-diplomati; långa AI-spel når en vinnare.
8. Gränssnitt: diplomatipanel, inkommande förslag, kartmarkering (fiender/allierade).
9. Slutgranskning.

## Review Focus

1. Order med okänd nation, sig själv som mål, fel relation för förslagssorten, svar på någon annans förslag,
   förfallna förslag, byte utan täckning: avvisas, inget ändras.
2. Krig förklaras medan arméer står i/marscherar genom den andres land: ingen krasch, strid eller stopp som väntat.
3. Allians bryts eller nation utslås med öppna förslag/avtal: inget hänger kvar som kan kraschas på.
4. Sparat spel v2 eller skadat v3: Nytt spel, ingen krasch.
5. 100 nationer: relationer (4950 par) och minne (100×100) håller prestandan; 1000 steg med AI på några sekunder.

## Beslut under genomförandet (avvikelser från utkastet ovan)

- Arméer som står i (eller är på väg in i) den andres land när fred sluts eller ett avtal sägs upp skickas
  hem till sin huvudstad. Enklast och kan inte fastna i en enklav. Kostnad om fel: en armé "teleporteras".
- Seger med allierade kräver att vinnaren själv äger minst 30 % (`VICTORY_OWN_PERCENT`). Utan detta vann ett
  block av små allierade redan dag 3–11 utan strid. Kostnad om fel: segrar kommer något senare.
- Ett accepterat byte där någon inte längre har råd vägras som order (inget ändras) i stället för en
  "misslyckad affär"-händelse. Förslaget ligger kvar tills det går ut.
- Inget krigsförklaringsintervall per nation: datorn förklarar bara krig när den inte redan är i krig, väljer
  bland lika svaga grannar den med färst krig, och håller en sluten fred i 10 dygn. När paret senast slöt fred
  sparas i tillståndet (`peaceMade`, per par) och visas i vyn bara för par där tittaren ingår.
- Bara arméer som har en fiende i provinsen deltar i striden; en neutral armé står vid sidan.
- En marsch stannar före land som stängts under vägen, och arméer som står kvar i en erövrad provins
  där de inte längre får vara skickas hem.
- Vyn visar vad andra tycker om dig (`opinionOfMe`) och vad du själv tycker (`myOpinion`), aldrig vad två
  andra tycker om varandra. Krig och allianser mellan andra är offentliga (`atWarWith`, `alliedWith`).
- Sparformat v3 kontrollerar nu även att moral är ett heltal 0–100, och gamla sparnycklar tas bort.
