# Frontlinje etapp 2 – ekonomi och byggnader (plan)

**Spec:** docs/superpowers/specs/2026-12-20-frontlinje-design.md (avsnittet Etapp 2) samt förslaget Alexander godkände 2026-12-21.

**Mål:** resurser, byggnader som låser upp enhetstyper, rekrytering som kostar, fyra enhetstyper, AI som bygger och rekryterar.

## Beslut (siffror i `src/sim/balance.ts`)

- Sparformat `version: 2`. Äldre sparade spel kastas (Nytt spel visas).
- Resurser: mat, virke, järn, kol, olja + pengar. Varje provins har en resurs (slumpas efter terräng i mapgen).
  Per dygn: 10 × moral % av resursen (+50 % med fabrik) och 10 × moral % pengar.
- Varje enhet äter 1 mat per dygn. Räcker inte maten: lagret blir 0 och moralen sjunker 10 i alla egna provinser (i stället för +5).
- Uppror: provins med moral under 20 har 25 % risk per dygn: ingen produktion det dygnet, pågående bygge och rekrytering avbryts.
- Startlager: mat 60, virke 60, järn 40, kol 30, olja 20, pengar 200. Huvudstaden startar med kasern. Gratisenheten per dygn tas bort.
- Byggnader (en av varje per provins, ett bygge i taget per provins): kasern, fabrik, fästning (−40 % skada för ägaren), järnväg (dubbel fart ut ur egen provins).
- Enheter: infanteri, kavalleri (kasern), artilleri, pansarbil (fabrik). En rekrytering i taget per provins.
  Styrka per enhet anfall/försvar (försvar = i egen provins): 2/2, 3/1, 5/2, 5/3. Fart km/h: 4, 8, 3, 12.
- Nya order: `build`, `recruit`. Vyn visar eget lager; byggnader bara i synliga provinser.
- AI: rekryterar starkaste enhet den har råd med och mat till, bygger fabrik i huvudstaden, kasern vid gränsen, fästning i huvudstaden.
- Jämnare startområden (utjämningspass efter tillväxten) och fart 20 000×.

## Uppgifter (TDD, en commit per uppgift)

1. Typer, balans, startläge, sparformat v2.
2. Dygnsekonomi: produktion, mat, svält, uppror.
3. Order `build` och `recruit`, färdigställande.
4. Enhetstyper i strid och marsch, fästning, järnväg.
5. Vy. 6. AI. 7. Jämna startområden, fart 20 000×. 8. Gränssnitt. 9. Slutgranskning.

## Review Focus

1. Order med okänd byggnad/enhet, annans provins, för lite resurser: avvisas utan att lagret ändras.
2. Provins erövras under bygge/rekrytering: inget levereras till fel nation, inget kraschar.
3. Svält och uppror i långa AI-spel: lager blir aldrig negativa eller icke-heltal; spelet når en vinnare.
4. Sparat spel v1 eller skadat v2: Nytt spel, ingen krasch.
5. 100 nationer: prestanda oförändrad (1000 steg med AI på några sekunder).
