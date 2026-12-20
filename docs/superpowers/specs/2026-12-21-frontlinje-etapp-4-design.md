# Frontlinje etapp 4 – världskarta, statsstyre och nytt utseende

Godkänd av användaren 2026-12-21 ("ok, kör"). Etapp 3 är sammanslagen i master (e1c5cdc).

## Varför

Användaren vill att Frontlinje ser ut och känns som ett klassiskt historiskt kartspel: en riktig världskarta i pergament- och bläckstil, en menyrad i mörkt trä med guldkanter, och en sidopanel med flikar där man styr sitt land med reglage. Reglerna från etapp 1–3 (krig, ekonomi, diplomati) behålls; det här är utseendepasset som användaren tidigare sa skulle komma senare, plus de nya reglerna för skatt, budget, stabilitet, missnöje och styrelseskick.

## Mål

- Riktig världskarta från world-atlas 2.0.2 (110m), hämtad från jsdelivr vid byggtid och sparad i spelet. Varje land blir en nation; dess yta delas i provinser (1–20 beroende på beboelig yta, totalt omkring 500). Krig och erövring sker provins för provins som förut.
- Sjövägar mellan landmassor (England–Frankrike, Japan, Australien, Amerika–Europa via Grönland/Island osv.) så att alla provinser går att nå.
- Kartstil: djupt bläckblått hav med vinjett, dämpade jordfärger per nation (olivgrönt, ockra, vinrött, skifferblått m.fl., grannar olika), tunna bläcklinjer som gränser, mjuk zoom och panorering, guldglöd och liten tooltip vid hovring.
- Fullskärmskarta. Menyrad överst i mörkt trä/läder med tunn guldkant och serif-rubriker: datum, Guld, Stabilitet, Inflytande, paus och 1×/2×/3×.
- Klick på ett land: sidopanel glider in från höger, pergament i guldram. Flikar: Översikt, Ekonomi, Politik, Diplomati. Mätare för stabilitet och missnöje, reglage för skatt och budget som direkt visar effekten.
- Nya regler i `src/sim`: skattesats, budgetfördelning (militär, förvaltning, infrastruktur, välfärd), stabilitet, missnöje, inflytande, styrelseskick med reform.
- Tekniken: React + Tailwind CSS + lucide-react för gränssnittet, d3-geo + d3-zoom + topojson-client för kartan (användarens önskemål).

## Icke-mål

- Ingen sjöstrid eller flotta; sjövägar är bara långsammare kanter.
- Inga verkliga befolkningssiffror eller historiska gränser; spelet är fiktivt på en verklig karta.
- Ingen flerspelarlogik ännu.

## Beslut som är mina (användaren kan ändra)

- Provinsindelningen räknas fram en gång vid byggtid och sparas som data (`src/world/worldData.json`), så alla spel har samma karta och den inte räknas om vid varje start.
- Antarktis och Franska sydterritorierna är inte med. Rysslands flik öster om datumlinjen tas bort.
- Spelaren väljer land vid nytt spel (förval Sverige). Alla andra länder styrs av datorn (omkring 175 nationer).
- Sjövägar tar dubbelt så lång tid som land.
- Tid: 1×/2×/3× ersätter dagens fartknappar (exakta värden i planen).
- Missnöje över 75 ger risk för uppror (bygger på etapp 2:s uppror). Stabilitet påverkar produktion och moral.
- Guld i menyraden är etapp 2:s pengar; övriga resurser visas i Ekonomi-fliken.
- Etapp 2:s byggknappar och etapp 3:s diplomati flyttar in i de nya flikarna.
- Utseendet hämtar känsla (inte innehåll) från Europa Universalis IV, som användaren gillar: målad relief, böjda serif-namn över länderna, mörk ram med guld, flagga+styrka för arméer, mörka tooltips med guldkant, ett "Pausat"-band.
