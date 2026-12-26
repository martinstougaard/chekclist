# WMS Site-tjekliste

Web-app til at gennemgå tjeklisten, når et nyt site bygges i WMS – både i **test** og i **produktion**.

- **Forside:** alle sites med ansvarlig, oprettelsesdato, deadline og procesbarer (samlet, test og produktion).
- **Site-side:** tjeklisten for test og produktion, afkrydsning (✓) eller "ikke relevant" (–), underopgaver, vejledning pr. opgave og kommentarer på opgaver og på hele sitet.
- **Ekstra opgaver til ét site:** nederst på hvert site kan alle brugere tilføje opgaver, der kun gælder det site, fx noget sitet selv har bedt om. De kan gælde test, produktion eller begge, og de tæller med i procesbarerne.
- **Technical go-live:** kører før go-live på samme måde, med egne kort, tider og kommentarer. Sitet får mærket **Teknisk live**, når den er gennemført, og go-live er låst, indtil det sker. Tiderne indgår ikke i statistikken.
- **Go-live:** en "Go-live"-knap på hvert site åbner en side med store handlingskort, der køres igennem i rækkefølge. Start- og sluttid gemmes for hvert kort, og man kan skrive kommentarer til selve go-live'et. Siden **Go-live** i menuen viser statistik over tid.
- **Live:** sites, der allerede var live, før de kom ind i appen, markeres med flueben i *Sitet er allerede live* (ved oprettelse eller under *Rediger site*). Når et site har gennemført go-live, står der et grønt **Live** ved deadline (på forsiden og på sitet) i stedet for "Overskredet" eller antal dage.
- **Åbne spørgsmål på forsiden:** hvert site med åbne spørgsmål efter go-live får et gult mærke ved navnet, fx "2 åbne spørgsmål".
- **Spørgsmål efter go-live:** på hvert site kan man registrere spørgsmål fra brugerne, løsningen og en forebyggende handling til næste go-live. Siden **Spørgsmål** i menuen samler dem fra alle sites.
- **Test, produktion eller begge pr. opgave:** under *Opgaver* vælger administratoren for hver opgave, om den gælder test, produktion eller begge (standard). Underopgaver følger deres opgave. Opgaver, der ikke gælder et miljø, vises og tælles ikke dér.
- **Tildeling:** på sitet kan hver opgave tildeles en kollega, separat for test og produktion. Tildeles en overskrift, får alle underopgaver samme person. Filteret *Kun mine opgaver* viser kun det, der er tildelt dig.
- **Mine opgaver:** menupunktet *Mine opgaver* samler dine åbne opgaver pr. site og miljø og viser et tal med, hvor mange du har. På forsiden står "N til dig" ved de sites, hvor du har åbne opgaver. En opgave tæller som åben, til den er ✓ eller –.
- **Nye opgaver på live sites:** et site er live, når det er markeret "allerede live", eller dets go-live er afsluttet (teknisk live alene tæller ikke). Opretter en administrator en ny opgave eller underopgave, krydses den automatisk af som udført på de sites, i de miljøer opgaven gælder for. Stemplet viser administratoren. Det gælder ikke ekstra opgaver oprettet på et enkelt site.
- **Egne opgaver:** øverst under *Mine opgaver* kan du tilføje dine egne opgaver, uden tilknytning til et site, og markere dem som let, mellem eller svær. Alle brugere kan se hinandens egne opgaver, men kun ejeren kan afkrydse og slette sine. Dine åbne egne opgaver tæller med i tallet i menuen. Hver opgave kan knyttes til et site (valgfrit), viser oprettelses- og udførtdato og har en kommentartråd, som alle kan skrive i. Kræver migration 009 og 010.
- **Henvendelser:** menupunktet *Henvendelser* bruges til hurtigt at registrere en henvendelse fra en implementeringsspecialist: specialist (fra en fast liste), kategori og valgfrit site, tid brugt, behandlet af og note. Kategorierne er **A** (burde vide det, står i SOP/guide eller oplæring), **B** (svær, evt. behov for målrettet undervisning) og **C** (teknisk fejl hos os). SME og administratorer ser desuden en belastningsgraf (søjler pr. dag efter kategori) med procentfordeling, gennemførte go-lives på den faktiske dato, planlagte go-lives som stiplet markering og de første 14 dage efter hvert go-live som hypercare. Tidsrummet kan vælges (standard: 1 måned tilbage og 1 uge frem), og man kan filtrere på kategori, specialist og behandlet af. Sites markeret "allerede live" er ikke med i grafen. Specialistlisten vedligeholdes nederst på siden (en specialist med henvendelser kan skjules, men ikke slettes).
- **Rollen Support:** oprettes under *Brugere* (vælg rollen *Support*). Support ser kun *Henvendelser* og sine egne registreringer, som de kan rette og slette. Begrænsningen ligger i databasen (en "restrictive" politik på alle andre tabeller), ikke kun i menuen. **Opretter du senere nye tabeller i databasen, så kør `select public.lock_out_support();` bagefter**, så support også er låst ude af dem.
- **Stempel:** på alle udførte (og irrelevante) rækker står, hvem der satte status og hvornår, uanset om opgaven var tildelt vedkommende.
- **Opgaver (administratorer):** opret sektioner, opgaver og underopgaver, og sortér dem i den rækkefølge, de skal vises. Her oprettes også go-live-handlingerne (fanen *Go-live-handlinger*, hvor man vælger mellem *Technical go-live* og *Go-live*).
- **Brugere (administratorer):** opret kolleger med e-mail og adgangskode (ingen mail sendes), nulstil adgangskoder og vælg, hvem der er administrator.

Teknik: React + Vite, Supabase (database og login), Netlify (hosting og én funktion til brugeradministration).

---

## Sådan sætter du det op (første gang)

### 1. Supabase (database og login)

1. Opret en konto på [supabase.com](https://supabase.com) og et nyt projekt. Vælg en EU-region.
2. Gå til **SQL Editor → New query**, indsæt hele indholdet af `supabase/schema.sql`, og tryk **Run**.
3. Gå til **Authentication** og find indstillingen **Allow new users to sign up** (under *Sign In / Providers* → *User Signups*). **Slå den fra**, så kun administratorer kan oprette brugere.
4. Gå til **Authentication → Users → Add user → Create new user**. Skriv din egen e-mail og en adgangskode, og sæt flueben i *Auto Confirm User*. Den **første bruger bliver automatisk administrator**.
5. Find tre værdier, som du skal bruge i trin 3:
   - **Project URL:** tryk på **Connect** øverst i projektet. Den ser ud som `https://abcdefghijklmnop.supabase.co`.
   - **Publishable key** (`sb_publishable_…`) og **Secret key** (`sb_secret_…`): gå til **Settings → API Keys** og vælg fanen *Publishable and secret API keys*. Står der en knap, der hedder *Create new API keys*, så tryk på den først.

   Supabase kalder de ældre nøgler `anon` og `service_role` for forældede, så brug de nye.

### 2. Læg koden på GitHub

Opret et (privat) repository på GitHub og læg projektmappen op. Filen `.env` skal **ikke** med (den er udelukket i `.gitignore`).

### 3. Netlify (hosting)

1. Opret en konto på [netlify.com](https://www.netlify.com) → **Add new project → Import an existing project** og vælg dit repository. Build-indstillingerne står i `netlify.toml`, så du behøver ikke ændre dem.
2. Under **Project configuration → Environment variables** tilføjer du:

   | Navn | Værdi |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_ANON_KEY` | Publishable key (navnet står som `ANON`, fordi koden læser det navn) |
   | `SUPABASE_URL` | Project URL (samme som ovenfor) |
   | `SUPABASE_SERVICE_ROLE_KEY` | Secret key. Markér den som **secret**. |

   Secret key giver fuld adgang til databasen. Den må **aldrig** have `VITE_` foran, og den må ikke ligge i git.
3. Tryk **Deploy**. Notér adressen, fx `https://dit-navn.netlify.app`.

### 4. Fortæl Supabase, hvor appen ligger

I Supabase: **Authentication → URL Configuration**
- **Site URL:** adressen fra Netlify.
- **Redirect URLs:** tilføj samme adresse (fx `https://dit-navn.netlify.app/**`).

Uden dette virker linket i "glemt adgangskode" ikke.

### 5. Log ind og kom i gang

1. Åbn appen og log ind med den bruger, du lavede i trin 1.4.
2. Gå til **Opgaver** og byg listen op: sektioner → opgaver → underopgaver.
3. Gå til **Brugere** og opret dine kolleger: skriv navn og e-mail, tryk **Lav en** for en adgangskode, og giv oplysningerne videre. De kan selv skifte adgangskoden under *Adgangskode*.
4. Gå til **Sites → + Nyt site**.

---

## Sådan virker det

- **Test og produktion** har præcis samme opgaver, men afkrydses hver for sig.
- **Procesbarer:** hvert trin (hver underopgave, og selve opgaven) tæller som ét. *Ikke relevante* trin (–) tæller ikke med. En bar når først 100 %, når alt er færdigt eller markeret irrelevant. *Samlet* er test og produktion lagt sammen.
- **Opgave med underopgaver** bliver *ikke* færdig automatisk. Overskriften har sit eget ✓, som nogen skal trykke på, og det kan først gøres, når alle underopgaver er ✓ eller –. Åbnes en underopgave igen, åbnes overskriften også. Et – på overskriften markerer hele opgaven og alle underopgaver som ikke relevante.
- **Ekstra opgaver** ligger i en egen sektion nederst på sitet ("Ekstra opgaver til dette site"). Man tilføjer dem i boksen under listen og vælger, om de gælder test, produktion eller begge. Kun opgaver for det miljø, man står i, vises, og kun de tæller med dér. Alle brugere kan rette og slette dem (✎ ved opgaven). Sletter man en, forsvinder dens afkrydsninger og kommentarer også.
- **Ændrer du listen**, slår det igennem på alle sites med det samme. Nye opgaver dukker op som åbne på eksisterende sites, og procenterne regnes om.
- **Sletter du en opgave**, forsvinder dens afkrydsninger og kommentarer også.
- **Live-opdatering:** krydser en kollega af, mens du har sitet åbent, opdateres siden af sig selv.

## Technical go-live og go-live

To begivenheder, der virker ens: **Technical go-live** kommer altid først, og **Go-live** er låst (🔒), indtil sitet har gennemført technical go-live. Technical go-live har sin egen knap på sitet, sin egen liste af handlinger og sine egne kommentarer. Når den er gennemført, får sitet mærket **Teknisk live** på forsiden og på sitet. Tiderne fra technical go-live gemmes, men indgår ikke i statistikken. Beskrivelsen herunder gælder for begge.

**Opret handlingerne (administratorer):** Opgaver → fanen *Go-live-handlinger*, og vælg først *Technical go-live* eller *Go-live*. Tilføj handlingerne, sortér dem, og skriv evt. en vejledning til hver. Sæt kryds i *Sideløbende* ved en handling, der løses af en anden samtidig med den første (fx DNS og certifikat). Den kan så startes og afsluttes uafhængigt af rækkefølgen.

**Gennemfør et go-live:** åbn sitet og tryk **Go-live**. Tryk **Start go-live**, og tiden begynder at løbe:

- Handlingerne vises som store kort. Det første kort i rækkefølgen er straks aktivt.
- Trykker man **Færdig** på det aktive kort, gemmes sluttiden, og det næste kort starter automatisk på nøjagtig samme tidspunkt. Kort, der venter, kan ikke afsluttes.
- Sideløbende kort har deres egen **Start** og **Færdig**.
- Ved en fejl trykker man **Fortryd** på kortet (muligt, så længe det næste kort ikke er afsluttet).
- Go-live er gennemført, når alle kort, også de sideløbende, er færdige. Flere kan have siden åben samtidig, og den opdaterer sig selv.
- Knappen kan altid trykkes. Er tjeklisten ikke færdig, vises bare en advarsel.
- Et site har ét go-live. **Nulstil** sletter tiderne, så man kan starte forfra (kommentarerne bevares). Nulstilling kan gøres af administratorer og af den, der startede go-live'et.

**Kommentarer:** nederst på go-live-siden kan alle notere, hvad der gik godt eller skidt.

**Statistik:** menupunktet *Go-live* viser antal gennemførte, gennemsnit, hurtigste og seneste tid, samlet tid pr. go-live over tid og gennemsnit, hurtigste og langsomste tid pr. handling.

Hvert go-live får sin egen kopi af handlingerne, så senere ændringer eller sletning af en handling ikke ændrer tidligere målinger. Sletter man selve sitet, forsvinder dets go-live også. Tiderne tages fra browserens ur på den computer, der trykker, så computerne bør have rigtig tid.

## Spørgsmål efter go-live

Efter et site er gået live kommer der ofte spørgsmål fra brugerne. Dem registrerer du på sitet under fanen **Spørgsmål efter go-live**:

1. Skriv spørgsmålet og evt. hvem der spurgte, og tryk **Registrér spørgsmål**.
2. Udfyld **Løsning** og **Forebyggende handling** (hvad vi kan gøre, så spørgsmålet ikke kommer næste gang). Felterne gemmes, når du forlader dem.
3. Sæt kryds i *Forebyggende handling er udført*, når handlingen er gennemført, og tryk **Markér som løst**, når spørgsmålet er besvaret.

Menupunktet **Spørgsmål** viser alle spørgsmål på tværs af sites med filtre: *Åbne*, *Forebyggelse mangler* (handling skrevet, men ikke udført) og *Uden forebyggende handling*. Der kan søges i teksten. Her kan man også rette og afslutte dem.

## Opdatering af en database, der allerede kører

Når der kommer nye funktioner, der kræver ændringer i databasen, ligger der en fil i `supabase/migrations/`. Rækkefølgen er:

1. Kør filen i Supabase → **SQL Editor** (indsæt indholdet, og tryk **Run**). Filerne er skrevet, så de kan køres igen uden skade, og de sletter ikke data.
2. Læg derefter den nye kode på GitHub. Netlify bygger sitet om af sig selv.

Gør det i den rækkefølge. Lægger du ny kode op, før databasen er opdateret, kan sitesiden vise en fejl, indtil SQL'en er kørt.

| Fil | Hvad den gør |
|---|---|
| `002_ekstra_opgaver_pr_site.sql` | Tilføjer ekstra opgaver, der kun gælder ét site. |
| `003_go_live.sql` | Tilføjer go-live: handlinger, tidsmåling og kommentarer. Kør den, hvis 002 allerede er kørt. |
| `004_sporgsmaal_efter_go_live.sql` | Tilføjer spørgsmål efter go-live (spørgsmål, løsning og forebyggende handling). |
| `007_miljoe_pr_opgave_og_tildeling.sql` | Tilføjer test/produktion pr. standardopgave (alle eksisterende bliver "begge") og tildeling af opgaver. |
| `008_autoafkryds_paa_live_sites.sql` | Nye opgaver og underopgaver krydses automatisk af på sites, der er live. |
| `009_egne_opgaver.sql` | Egne opgaver med sværhedsgrad (let/mellem/svær) under Mine opgaver. |
| `010_egne_opgaver_site_og_kommentarer.sql` | Valgfrit site og kommentarer på egne opgaver. |
| `011_henvendelser_og_support.sql` | Henvendelser (A/B/C), specialistliste og den nye rolle *Support*, som kun har adgang til henvendelser. |
| `006_allerede_live.sql` | Tilføjer fluebenet "Sitet er allerede live". |
| `005_technical_go_live.sql` | Gør go-live til to slags (technical go-live og go-live). Eksisterende go-live-data bevares som go-live. |

En helt ny installation behøver ikke disse filer, for `schema.sql` indeholder allerede alt.

## Kør lokalt (valgfrit)

```bash
npm install
cp .env.example .env     # udfyld VITE_SUPABASE_URL og VITE_SUPABASE_ANON_KEY
npm run dev              # http://localhost:5173
npm test                 # tester fremskridtsberegningen
```

Oprettelse, adgangskoder og fjernelse af brugere går via Netlify-funktionen og virker derfor kun på det udgivne site, eller lokalt med [Netlify CLI](https://docs.netlify.com/cli/get-started/) (`netlify dev`) og `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` i `.env`.

## Gode at vide

- **Supabase gratis-plan pauser projektet efter 7 dages inaktivitet.** Data bevares. Åbn projektet i Supabase-dashboardet og tryk *Restore*, hvis appen ikke svarer efter en lang ferie. Pro-planen (25 USD/md.) fjerner pausen.
- **Ingen mails:** brugere oprettes med adgangskode, så appen er ikke afhængig af Supabases mailafsender. "Glemt adgangskode" på login-siden sender en mail og virker derfor kun, hvis mail er sat op under *Authentication → SMTP Settings*. Ellers nulstiller en administrator adgangskoden under *Brugere → Ny adgangskode*.
- **Sikkerhed:** adgangen styres i databasen (Row Level Security i `schema.sql`), ikke kun i appen. Kun administratorer kan ændre opgavelisten, også hvis nogen forsøger at kalde databasen direkte.
- **Backup:** gratis-planen har ingen automatiske backups. Overvej en jævnlig eksport (*Database → Backups* i Supabase, eller `pg_dump`), hvis listen bliver forretningskritisk.

## Mappestruktur

```
supabase/schema.sql              Database: tabeller, rettigheder, automatisk profil ved ny bruger
supabase/migrations/             Opdateringer til en database, der allerede kører
netlify/functions/admin-users.mjs  Opret brugere, sæt adgangskoder og fjern brugere (bruger service_role-nøglen)
src/lib/progress.js              Fremskridtsberegning (testet)
src/lib/api.js                   Alle kald til databasen
src/lib/golive.js                Go-live: rækkefølge, tidsstempler og statistik (testet)
src/pages/                       Forside, site-side, go-live, statistik, opgaveadmin, brugeradmin, login
```
