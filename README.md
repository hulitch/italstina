# Italština – prototyp AUTO

Funkční statická PWA s českým rozhraním pro procvičení 20 italských slovíček a frází. Běží bez backendu, knihoven, placeného API, účtu nebo sestavení. Vývoj a testy lze dělat ve Windows; Mac ani Xcode nejsou potřeba.

Aktuální verze: **0.2.1**. Tato složka obsahuje celý zdrojový kód a testy.

## Rychlé spuštění ve Windows

Potřebujete Node.js 20 nebo novější. Otevřete PowerShell v této složce:

```powershell
node scripts/serve.mjs
```

Otevřete **http://localhost:4173/**. Server zastavíte pomocí `Ctrl+C`. Není nutné spouštět `npm install`. Pokud máte npm, funguje i `npm start`.

Soubory neotevírejte poklepáním přes `file://`; moduly, mikrofon a Service Worker potřebují webový server. Windows slouží pro vývoj: dostupnost rozpoznávání a nainstalovaných hlasů závisí na prohlížeči a systému. Pro cílové ověření použijte skutečný iPhone.

## Jak funguje AUTO

1. Klepněte na **Spustit výuku** a povolte hlasovou službu / mikrofon, pokud se prohlížeč zeptá.
2. Aplikace vysloví pouze české slovíčko a ihned po skončení hlasu spustí italské rozpoznávání.
3. Po zapnutí mikrofonu a krátkém tónu odpovězte italsky. Na zahájení odpovědi je až 8 sekund; hotová odpověď se zpracuje hned, na vypršení limitu se nečeká. Rozpoznávač může sám skončit dříve; již započatá řeč dostane další čas na dokončení.
4. Správná odpověď rovnou spustí další české slovíčko, bez pochvaly. Chyba nebo „Nevím“ přehraje pouze správný italský překlad a ihned zopakuje stejnou českou otázku. Na další slovo se přejde až po správné odpovědi.
5. Po 20 správně zodpovězených výrazech se zastaví bez závěrečné hlasové hlášky. Výsledky se v této fázi trvale neukládají.

Verze **0.2.0** odstranila české příkazové okno i pevné prodlevy 250/350 ms. V běžném cyklu zaznívají pouze otázky a při chybě italské překlady; bez oznámení jazyka, pauzy, ticha nebo dokončení. Skutečná rychlost stále závisí na událostech hlasové služby: mikrofon se spouští po dokončení syntézy a vyhodnocení počká na potvrzení ukončení poslechu, aby se nespojily dvě relace.

Tóny jsou krátké zvuky vytvořené v prohlížeči. Zelený mikrofon znamená, že skutečně přišla událost spuštění rozpoznávání, nikoli pouze že byl odeslán požadavek.

| Český příkaz | Výsledek |
| --- | --- |
| Nevím | Vysloví italský překlad a ihned zopakuje stejnou českou otázku. |
| Zopakuj otázku | Zopakuje aktuální otázku bez posunu. |
| Pauza | Pozastaví otázky, dál poslouchá češtinu. |
| Pokračovat | V pauze obnoví aktuální otázku. |
| Ukončit výuku | Ukončí výuku a vypne mikrofon; funguje také v pauze. |

České příkazy se za běžné výuky přijmou, **pokud je italský rozpoznávač přesně přepíše**. To nelze zaručit. V pauze se poslouchá česky a přijímají se Pokračovat a Ukončit výuku. Během přehrávání hlasu aplikace neposlouchá. Dotyková tlačítka umožňují okamžitou pauzu nebo ukončení i během přehrávání. „Nevím“ přepsané jako jiný nesprávný výraz se také opraví a otázka zopakuje.

**Jeden jazyk při odpovědi:** `SpeechRecognition.lang` určuje jediný jazyk relace. AUTO používá `it-IT`, pouze v pauze `cs-CZ`. Nespouští druhý mikrofon ani nevkládá české čekací okno. Každý poslech používá novou instanci rozpoznávače, až když předchozí potvrdí `end`. [MDN: jazyk rozpoznávání](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/lang), [MDN: událost end](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/end_event).

Hodnocení porovnává přepis s přesným překladem a povolenými variantami v `src/words.js`. Ignoruje velikost písmen, diakritiku, interpunkci a přebytečné mezery. Nejde o fonetické hodnocení přízvuku; rozpoznávač může správnou výslovnost přepsat nesprávně. Ticho se nepovažuje za chybný překlad. Po třech kolech bez odpovědi se výuka přeruší s možností obnovy.

## Výběr a stálost hlasů

Verze 0.2.1 zachovává původní automatický český hlas: první dostupný hlas `cs-CZ`, případně jinou oblast stejného jazyka. Pro italštinu preferuje výchozí `it-IT`. Ruční výběr v diagnostice má přednost a ukládá se pro příští otevření v daném prohlížeči. Hlas jiného jazyka se explicitně nevybírá.

Web Speech API neuvádí pohlaví. Ženský hlas proto vyberte a ověřte poslechem v diagnostice. Když systém ještě neposkytl seznam hlasů nebo zvolený hlas chybí, aplikace předá syntéze požadovaný jazyk a nechá výběr na prohlížeči; spuštění neblokuje. Výslovnost a dostupné hlasy je nutné ověřit na konkrétním iPhonu. [MDN: vlastnosti SpeechSynthesisVoice](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice).

Oba vybrané hlasy se uzamknou při spuštění výuky, včetně pauzy a návratu z pozadí. Rychlost je `0.9`, přirozená výška `1`, hlasitost `1`. Výběr lze změnit po ukončení výuky. Při systémovém výběru bez konkrétního hlasu řídí hlas prohlížeč, takže jeho barvu nelze garantovat. Výsledky výuky se neukládají.

## Diagnostika na iPhonu

Otevřete panel **Diagnostika hlasu** a postupujte takto:

1. Přehrát češtinu a Přehrát italštinu – ověřte ženský hlas, rodilou výslovnost, hlasitost a tempo. Případně před výukou vyberte jiný hlas.
2. Poslech češtiny – řekněte „Nevím“. Zkontrolujte přepis a informaci o příkazu. Zopakujte test s ostatními příkazy.
3. Poslech italštiny – řekněte „ciao“ nebo „grazie“.
4. Test přepínání CS → IT → CS – postupně řekněte „Zopakuj otázku“, „ciao“, „Pokračovat“. Po prvním klepnutí již mikrofon spouští aplikace sama.
5. Spusťte AUTO. Ověřte přímou správnou odpověď bez komentáře, chybu a Nevím se stejnou otázkou. Vyzkoušejte přesnost českých příkazů v italském poslechu; pokud selhávají, použijte tlačítka. V pauze ověřte české hlasové pokračování a ukončení.
6. Zamkněte telefon nebo přepněte aplikaci. Po návratu se má zobrazit přerušení a tlačítko Pokračovat.
7. Stejnou sérii proveďte v Safari i v aplikaci přidané na plochu. Jejich oprávnění a chování se mohou lišit.

**Stáhnout diagnostiku** vytvoří JSON s verzí aplikace, údaji o prohlížeči, seznamem hlasů, stavem výuky a maximálně 500 posledními událostmi. Události `stt.request`, `stt.start`, `stt.result`, `stt.error`, `stt.end` umožní odlišit podporu API od skutečně fungující služby. Test, který skončil bez přepisu, nepotvrzuje podporu jazyka. Export obsahuje přepisy toho, co bylo řečeno; před sdílením jej lze zkontrolovat. Zvuk nenahráváme do souboru. Diagnostika se sama nikam neposílá.

Podrobné limity, zdroje, chyby a tabulka ověření jsou v [docs/IOS.md](docs/IOS.md).

## iPhone bez veřejného publikování

`http://localhost:4173/` funguje na počítači, kde běží server. Na iPhonu znamená localhost **samotný iPhone**, nikoli počítač. Běžné `http://192.168…` není zabezpečený kontext pro PWA a hlasové funkce.

Pro neveřejný test na stejné Wi-Fi použijte lokální HTTPS:

1. Nainstalujte Windows verzi bezplatného nástroje [mkcert podle jeho dokumentace](https://github.com/FiloSottile/mkcert#installation). Vytvoří místní certifikační autoritu; není to veřejný hosting.
2. Zjistěte IPv4 počítače příkazem `ipconfig`. V následujících příkazech nahraďte ukázkovou adresu `192.168.1.50` skutečnou adresou počítače:

```powershell
mkcert -install
New-Item -ItemType Directory -Force certs
mkcert -cert-file certs/iphone.pem -key-file certs/iphone-key.pem localhost 127.0.0.1 192.168.1.50
node scripts/serve.mjs --host 0.0.0.0 --port 4173 --cert certs/iphone.pem --key certs/iphone-key.pem
```

3. Pomocí `mkcert -CAROOT` zjistěte složku autority. Přeneste na iPhone **pouze `rootCA.pem`**, nainstalujte profil a povolte plnou důvěru této vlastní autoritě v nastavení certifikátů. Postup popisuje [mkcert – mobilní zařízení](https://github.com/FiloSottile/mkcert#mobile-devices). Soubor `rootCA-key.pem` ani `iphone-key.pem` nikam nesdílejte; složka `certs/` je z Gitu vyloučena.
4. Na iPhonu otevřete `https://192.168.1.50:4173/`. Pokud Windows Firewall požádá o přístup, povolte server pouze pro soukromou domácí síť. Obě zařízení musí být ve stejné síti; izolovaná Wi-Fi pro hosty propojení obvykle nedovolí.
5. V diagnostice musí být zabezpečení dostupné. Testujte nejprve Safari a potom přidání na plochu. Po testu server zastavte. Dočasný profil autority lze z iPhonu odstranit, pokud jej už nepotřebujete.

Žádné certifikáty, síťové výjimky ani další nástroje tento prototyp sám neinstaluje. Jednodušší pozdější variantou je HTTPS adresa GitHub Pages.

## Pozdější publikování zdarma přes GitHub Pages

Projekt lze provozovat z veřejného repozitáře pomocí GitHub Pages bez placeného API nebo vlastní domény.

1. Na GitHubu vytvořte veřejný repozitář, například `italstina`. GitHub Pages je u GitHub Free zdarma pro veřejné repozitáře. [Podmínky a vytvoření Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site).
2. Nahrajte do kořene repozitáře `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, `.nojekyll` a složky `src/` a `icons/`. Lze uložit i celý projekt s README a testy. Nezahrnujte lokální certifikáty ani exporty diagnostiky. Žádné tajné klíče pro chod aplikace nepotřebujete.
3. V **Settings → Pages → Build and deployment** zvolte **Deploy from a branch**, větev **main**, složku **/(root)** a Save. [Nastavení zdroje publikování](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
4. Po dokončení nasazení otevřete adresu `https://UZIVATEL.github.io/italstina/`. Použijte HTTPS; v nastavení Pages zapněte **Enforce HTTPS**, pokud je volba dostupná. [HTTPS na Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https).
5. Na iPhonu otevřete adresu v Safari → Sdílet → **Přidat na plochu**. Pokud je nabídnuto Otevřít jako webovou aplikaci, zapněte tuto volbu. Proveďte diagnostiku i v aplikaci z plochy.

Všechny cesty jsou relativní, takže fungují i v podadresáři repozitáře. Vlastní doména není potřeba. Uživatelé aplikace nepotřebují GitHub účet. Veřejná adresa i zdrojové soubory budou přístupné ostatním.

## Offline režim a aktualizace

Service Worker ukládá rozhraní, slovíčka, skripty a ikony. Po prvním úspěšném načtení je rozhraní dostupné offline. **Offline rozhraní neznamená offline rozpoznávání řeči.** To záleží na Safari, jazyku a hlasové službě; nelze je zaručit. Tato aplikace nenutí vzdálenou ani místní implementaci rozpoznávání.

Při změně runtime souborů zvyšte `CACHE` v `sw.js`. Nový worker se připraví na pozadí a nevynutí restart probíhající výuky. Zavřete všechny karty dané aplikace i samostatnou PWA a znovu ji otevřete. Jednotlivé verze používají vlastní kompletní sadu souborů, aby se nemíchal starý a nový JavaScript. Mezipaměť je omezena na rozsah dané aplikace.

## Automatické ověření

```powershell
node --test
node scripts/check.mjs
```

Testy pokrývají překlady, příkazy, celý cyklus AUTO, Nevím, chybu, ticho, pauzu, souběh akcí, návrat z pozadí, časové limity a chyby rozpoznávače, CS/IT syntézu, Service Worker a HTTP server. Kontrola ověřuje také syntaxi, odkazy, manifest, velikosti PNG a dostupnost offline souborů. Nepotřebují síť, placené služby ani instalaci závislostí.

Testy používají simulované hlasové API: neověřují skutečné oprávnění, přesnost přepisu, kvalitu hlasů ani dostupnost služby v Safari. Výsledek ověření této verze a zbývající fyzické testy najdete v [docs/IOS.md](docs/IOS.md).

## Soubory a další fáze

| Soubor | Účel |
| --- | --- |
| `index.html`, `styles.css` | České responzivní rozhraní |
| `src/words.js` | 20 dvojic a povolené varianty odpovědí |
| `src/core.js` | Řízení lekce oddělené od prohlížeče |
| `src/speech.js` | Syntéza, rozpoznávání, časové limity a zrušení |
| `src/app.js` | UI, diagnostika, tóny, Wake Lock, životní cyklus |
| `sw.js`, `manifest.webmanifest`, `icons/` | Instalovatelná PWA a offline rozhraní |
| `scripts/serve.mjs` | Lokální HTTP/HTTPS server bez závislostí |
| `scripts/make-icons.mjs` | Znovuvytvoření PNG ikon pomocí Node.js |
| `tests/` | Automatické testy |

Import Excelu, lekce, režim TELEFON, desetiminutové bloky, plánované opakování, statistiky a trvalé ukládání výsledků nejsou součástí této fáze.
