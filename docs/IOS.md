# Safari a iOS: ověření hlasového prototypu

Kontrola projektu 9. 12. 2026, verze 0.2.1. Dokumentace vysvětluje návrh; skutečná použitelnost konkrétního iPhonu se musí změřit přímo na zařízení.

## Co podporuje platforma a co ověřuje aplikace

| Oblast | Zjištění | Řešení prototypu |
| --- | --- | --- |
| Rozpoznávání | WebKit oznámil rozpoznávání v Safari 14.1; používá hlasový engine Siri a uvádí nutnost povolené Siri. Samotná existence konstruktoru nedokazuje funkční službu. | Detekce `SpeechRecognition` i `webkitSpeechRecognition`; samostatné skutečné testy CS a IT. |
| Jazyk | `lang` je jeden jazyk relace. Automatické současné přepisy CS/IT nejsou smluvně zajištěny. | `it-IT` hned po otázce, `cs-CZ` pouze v pauze. České příkazy v italském přepisu jsou doplňková možnost bez záruky; tlačítka zůstávají dostupná. |
| Automatický restart | `end` znamená odpojení služby. API neposkytuje záruku neomezeného opakovaného startu bez zásahu uživatele. | Nová instance po `end`, bez přidaných prodlev v AUTO. Sekvenční diagnostický test CS → IT → CS zachovává vlastní pomalejší instrukce pro ověření obou jazyků. |
| Oprávnění a aktivace | Browser může odmítnout hlasové API i při přítomnosti konstruktoru. | Spuštění začíná dotykem; při chybě se cyklus zastaví a nabídne obnovu. Žádné obcházení oprávnění. |
| Syntéza | Hlasy a jejich jazyky poskytuje systém; seznam může přijít až událostí `voiceschanged`. API neuvádí pohlaví. | Ruční výběr má přednost. Jinak první český a výchozí italský hlas; při chybějícím seznamu systémový výběr podle `lang`. Konkrétní hlasy, tempo 0.9, výška 1 a hlasitost 1 jsou po dobu výuky uzamčené. Systémový fallback nelze hlasově zaručit. |
| Displej | Wake Lock vyžaduje zabezpečený kontext. Systém jej může odmítnout nebo uvolnit, například při přepnutí aplikace. Apple opravil Wake Lock pro aplikace z plochy v iOS/iPadOS 18.4. | Zámek jen za běhu výuky; zobrazení skutečného výsledku, uvolnění při konci a pokus o nové získání při pokračování. |
| Pozadí a zamknutí | PWA nemůže garantovat pokračování mikrofonu a JavaScriptu na pozadí ani po zamknutí. Wake Lock není povolení k běhu na pozadí. | `visibilitychange` a `pagehide` zastaví výuku. Po návratu je vyžadováno vědomé klepnutí na Pokračovat. |
| Instalace | Rozhraní PWA a dostupnost mikrofonu jsou oddělené věci. | Manifest, ikony, Service Worker, relativní scope; stejný hlasový test zvlášť v Safari a z plochy. |
| Cena a síť | Používají se pouze prohlížečové funkce bez vývojářského API klíče. Implementace služby může vyžadovat síť a zpracovávat zvuk vzdáleně. | Žádné placené API, vlastní backend ani analytika. Offline se garantuje pouze uložené rozhraní. |

### Zdroje

- [WebKit: New WebKit Features in Safari 14.1 – Web Speech API](https://webkit.org/blog/11648/new-webkit-features-in-safari-14-1/) – engine Siri a podmínka její aktivace.
- [MDN: SpeechRecognition.lang](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/lang) – volba jazyka.
- [MDN: SpeechRecognition.start](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/start) – spuštění a omezená dostupnost API.
- [MDN: SpeechRecognition end event](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/end_event) – konec služby.
- [MDN: Using the Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API) – rozpoznávání, syntéza a místní/vzdálené služby.
- [MDN: SpeechSynthesisVoice](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice) – dostupná metadata hlasu, bez údaje o pohlaví.
- [MDN: Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) – zabezpečení, viditelnost a uvolnění zámku.
- [WebKit chyba 254545, komentář 65](https://bugs.webkit.org/show_bug.cgi?id=254545#c65) – potvrzení opravy Wake Lock pro aplikace z plochy v 18.4; odkaz na [release notes Apple](https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes).

Z těchto podkladů neplyne záruka bezdotykového provozu na všech verzích iOS. Prototyp záměrně ukáže přerušení a příčinu, místo aby zobrazoval „poslouchám“, když mikrofon ve skutečnosti neběží.

## Ověření provedené v tomto projektu

- Verze 0.2.1: **43 automatických testů prošlo, 0 selhání**; prošla také statická kontrola souborů. Testy pokrývají přesný sled slov, absenci pevných prodlev, opakování chyb, výběr a stálost hlasů, systémový fallback a ukládání předvoleb. Hlasová logika publikované verze odpovídá aktuální funkční lokální verzi.
- Lokální HTTP server: úspěšné načtení HTML, CSS, JS modulů, manifestu, ikon a workeru; správné MIME typy; ostatní soubory se nevystavují.
- Prohlížeč v Codexu: načtení UI, otevření diagnostiky a zjištění dostupných hlasů; žádné konzolové chyby při této kontrole.
- Vizuální kontrola desktopového rozvržení a šířky 390 px odpovídající běžnému iPhonu.
- V diagnostice prohlížeč nahlásil registraci Service Workeru. Automatické testy workeru ověřují offline odpovědi, cache a izolaci rozsahu.
- Aktualizace cache v prohlížeči: stará otevřená karta nabídla informaci o aktualizaci; po zavření a znovuotevření se načetlo nové rozhraní.
- Po zastavení lokálního serveru se aplikace při obnovení stránky znovu úspěšně načetla z offline mezipaměti. Hlasová služba offline tím ověřena nebyla.
- **Neprovedeno:** fyzický iPhone/Safari, skutečné CS/IT rozpoznání řeči, automatické restarty na iOS, zamykání iPhonu a Wake Lock na iOS. Tyto výsledky nelze nahradit testy simulovaného API ani desktopovým náhledem.

## Testovací protokol pro skutečný iPhone

Vyplňte pro každou kombinaci zvlášť: model telefonu, verze iOS, datum, Safari nebo aplikace z plochy, adresa, Wi-Fi/mobilní síť, sluchátka/reproduktor. Přiložte diagnostický JSON.

| Krok | Očekávaný výsledek | Safari | PWA z plochy |
| --- | --- | --- | --- |
| První spuštění | HTTPS, povolení hlasové služby; žádná nekonečná smyčka žádostí | Neověřeno | Neověřeno |
| Český hlas | Ženský, srozumitelný a stejný po celou výuku | Neověřeno | Neověřeno |
| Italský hlas | Ženský, rodilá výslovnost včetně caffè a grazie, stejný po celou výuku | Neověřeno | Neověřeno |
| Český mikrofon | Správný přepis všech pěti příkazů v samostatných testech | Neověřeno | Neověřeno |
| Italský mikrofon | Správný přepis ciao / grazie / acqua | Neověřeno | Neověřeno |
| CS → IT → CS | Tři dvojice start/end bez dalšího dotyku a přepisy ve správných jazycích | Neověřeno | Neověřeno |
| Správná odpověď | Rovnou další slovíčko bez komentáře | Neověřeno | Neověřeno |
| Chybná odpověď | Pouze správný italský překlad a stejná česká otázka | Neověřeno | Neověřeno |
| Nevím | Překlad a ihned stejná česká otázka | Neověřeno | Neověřeno |
| Zopakuj otázku | Stejné slovo bez přičtení dokončení | Neověřeno | Neověřeno |
| Pauza / Pokračovat | Český poslech během pauzy, návrat bez dotyku | Neověřeno | Neověřeno |
| Ukončit výuku | Vypnutý mikrofon i po několika sekundách, také z pauzy | Neověřeno | Neověřeno |
| Tři kola ticha | Přerušení se zachováním otázky | Neověřeno | Neověřeno |
| Dlouhý průchod | Všech 20 výrazů bez dotyku a bez překryvu mikrofonů | Neověřeno | Neověřeno |
| Zamknutí / jiná aplikace / hovor | Přerušení; obnovení dotykem na stejné otázce | Neověřeno | Neověřeno |
| Displej | Zámek aktivní, pokud systém dovolí; jinak čitelné oznámení | Neověřeno | Neověřeno |
| Režim úspory energie | Případné odmítnutí zámku viditelné, žádný pád | Neověřeno | Neověřeno |
| Ztráta sítě | Srozumitelná chyba nebo pokračování, pokud služba funguje místně | Neověřeno | Neověřeno |
| Offline otevření | Dříve uložené rozhraní se otevře; hlas otestovat zvlášť | Neověřeno | Neověřeno |

## Když se něco nepodaří

| Událost / projev | Další krok |
| --- | --- |
| `not-allowed`, `NotAllowedError` | Ověřte oprávnění mikrofonu/rozpoznávání pro danou stránku; znovu spusťte dotykem. Pokud byl přístup trvale zakázán, změňte nastavení stránky nebo Safari. |
| `service-not-allowed` | Ověřte Siri a diktování; vyzkoušejte Safari místo aplikace z plochy. Cesty nastavení se liší podle iOS. |
| `language-not-supported` | Ověřte jazyky samostatně. Neměňte jazyk zařízení naslepo; nejprve uložte výsledek diagnostiky. |
| `network` | Zkontrolujte internet a dostupnost služby. Po opravě klepněte na Pokračovat. |
| `audio-capture` | Ukončete hovor / jiné použití mikrofonu a zkuste znovu. |
| `no-speech` | Nebyla zachycena řeč. AUTO zopakuje pouze otázku; po třech tichých kolech se přeruší. |
| `stt.request` bez `stt.start` | Po 10 s přijde chyba startu. Safari může vyžadovat nový dotyk nebo mít nedostupnou službu. |
| Chybí `stt.end` | Po 2,5 s od stop/abort se relace označí za zaseknutou. Další mikrofon se nespustí; obnovte stránku. |
| `speech-timeout` | Syntéza se nedokončila do 20 s. Ověřte hlas samostatně. |
| Přepis je jiný jazyk | Uložte CS/IT test; zkontrolujte `lang` u request/start/result. Samotné nastavení `lang` není důkazem toho, že jej služba skutečně respektovala. |
| Chybí vhodný hlas | V diagnostice vyberte hlas daného jazyka a ověřte jej poslechem. Při prázdném seznamu verze 0.2.1 použije systémový hlas podle jazyka. Pro změnu již uzamčených hlasů nejprve ukončete výuku. |
| Tón není slyšet | Zkontrolujte hlasitost; `tone.unavailable` znamená pozastavený/nedostupný Web Audio kontext. Pomůže nové spuštění dotykem. Rozpoznávání má samostatný stav. |
| Funguje Safari, ne PWA | Zůstaňte pro test v Safari a přiložte oba exporty. PWA instalace sama nedokazuje podporu rozpoznávání. |
| Staré rozhraní po změně kódu | Zvyšte verzi cache v `sw.js`, zavřete všechny karty i PWA a otevřete znovu. |

Názvy chyb jsou údaje z API, nikoli spolehlivá diagnóza konkrétního nastavení iOS. Export umožní další úpravy podle skutečného zařízení.
