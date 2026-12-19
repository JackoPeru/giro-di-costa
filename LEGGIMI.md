# Giro di Costa

Kart arcade locale per Windows 10/11 a 64 bit. Ogni gara schiera otto kart. Sul portatile ogni giocatore ha la propria visuale e chi gioca da solo usa tutto lo schermo. I telefoni sulla stessa rete comandano i kart. La lobby propone i 12 circuiti nell’ordine della tavola di riferimento, una gara singola oppure un Gran Premio da 4 gare.

Ogni circuito ha un ambiente proprio. Sceglilo nella lobby per vedere in anteprima paesaggio e illuminazione. Il clima fa parte della scenografia.

## Prima gara

1. Estrai tutta la cartella dallo ZIP. Apri **Avvia_Giro_di_Costa.cmd**. Windows potrebbe chiedere di consentire a Node.js l’accesso alla rete privata. Lascia aperta la finestra del gioco.
2. Collega i telefoni allo stesso Wi-Fi del PC. Al primo utilizzo, segui **Fiducia nel certificato del PC** qui sotto. Poi inquadra il QR di **Collega i telefoni**. Se il PC ha più reti, scegli l’adattatore corretto nella lobby.
3. Tocca **Apri il volante**. Scrivi il **nome pilota**. Puoi usare l'ultimo assetto o aprire il garage per scegliere **kart, motore e gomme**. Tieni il telefono in orizzontale con lo schermo verso di te e tocca **Attiva il volante**. Prima del via puoi ruotarlo a sinistra e a destra per vedere la risposta dello sterzo.
4. Se il telefono o il browser chiede il permesso per **movimento e orientamento**, scegli **Consenti** (su iPhone compare il popup di Safari, su Android Chrome il popup di Chrome). Tienilo fermo mentre rileva il centro; puoi scegliere il lato orizzontale che preferisci. Se il popup non compare, sul telefono appare un riquadro con le istruzioni e **Riprova**.
5. Sul PC scegli **Modalità** (**Gara singola** o **Gran Premio · 4 gare**), il tracciato o la coppa e la grafica, poi premi **Inizia gara** (o **Inizia Gran Premio**). I posti liberi li occupa la CPU, con mezzi diversi tra loro. Nella lista dei piloti, accanto a ogni telefono collegato c’è una **×** per rimuoverlo dalla sala se dà problemi; il telefono rimosso mostra un avviso e può rientrare ricaricando la pagina o inquadrando di nuovo il QR.

## Fiducia nel certificato del PC

Scarica il certificato pubblico dalla lobby sul PC. Usa il file `giro-di-costa.cer` per Android e il profilo `giro-di-costa.mobileconfig` per iPhone. Trasferisci il file direttamente da quel PC con un canale che controlli. La lobby mostra l'impronta SHA‑256 del certificato. Il QR apre il volante dopo che il telefono riconosce il certificato.

- **Android**. Cerca **Installa un certificato CA** nelle impostazioni di sicurezza e seleziona il file .cer. Il percorso dipende dal produttore.
- **iPhone**. Apri e installa il profilo in **Impostazioni → Generali → VPN e gestione dispositivo**, poi attiva la fiducia in **Impostazioni → Generali → Info → Impostazioni fiducia certificati**. [Istruzioni Apple](https://support.apple.com/it-it/102390).

La fiducia resta valida per le prossime partite sullo stesso PC. Puoi poi rimuovere il profilo o il certificato dalle impostazioni del telefono. Con un certificato già riconosciuto dal telefono, puoi inquadrare direttamente il QR. La tastiera funziona anche quando l'abbinamento è indisponibile.

## Garage sul telefono

Ogni giocatore sceglie il proprio mezzo direttamente dal telefono. Nel riquadro *Scegli il mezzo* trovi quattro kart illustrati, la scelta del motore e delle gomme. Le barre mostrano **Velocità**, **Accelerazione**, **Sterzo** e **Derapata** per la configurazione selezionata. Il telefono salva la scelta e la invia alla sala.

- **Classico**: equilibrato in tutti e quattro gli ambiti.
- **Razzo** è il più veloce sui rettilinei. Accelera più lentamente e richiede più anticipo in curva. Ha due alettoni e ruote posteriori grandi.
- **Rally** tiene meglio la traiettoria in derapata e ha il turbo di uscita più lungo. Ha meno ripresa e si riconosce da rollbar con luci, parafanghi e ruota di scorta.
- **Agilità** scatta prima degli altri e ha lo sterzo più reattivo. Ha il turbo di derapata più corto. È compatto e ha una bandierina.

Le differenze cambiano velocità massima, accelerazione, risposta dello sterzo e spinta dopo la derapata. Fra le manche di un Gran Premio, un telefono che resta collegato conserva la calibrazione e lo stato di pronto. Se modifichi l'assetto, conferma che sei pronto per la gara successiva. Il numero e il colore del pilota identificano il suo riquadro sulla TV.

## Gran Premio

Scegli **Modalità → Gran Premio · 4 gare** e una delle tre coppe: **GP della Neve** (Villaggio Nevaio, Pineta Silenziosa, Forte di Ghiaccio, Neve Perpetua), **GP delle Luci** (Mercato di Natale, Baia delle Luci, Circuito Aurora, Notte dell’Orso) oppure **GP Avventura** (Fabbrica dei Regali, Ghiaccio Vivo, Stella Cadente, Slitta Express). Ogni coppa attraversa 4 circuiti diversi.

- Dopo ogni gara compaiono la classifica generale (punti, tempo totale, giro veloce con il circuito in cui è stato segnato) e il risultato della gara appena conclusa (posto, punti, tempo, giro veloce).
- Punteggi: 15, 12, 10, 8, 6, 4, 2, 1 ai primi otto classificati. Chi non taglia il traguardo non prende punti; il tempo totale somma le gare completate. A parità di punti valgono le gare concluse, poi il tempo totale, poi il giro veloce.
- Tra una gara e l’altra puoi cambiare mezzo e assetto sul telefono. **Prossima gara** si attiva quando almeno un partecipante è collegato e tutti i partecipanti collegati sono pronti. Se qualcuno salta una manche, un kart CPU completa la griglia e il pilota assente conserva i punti già ottenuti. **Torna alla sala** abbandona il Gran Premio.
- Dopo la quarta gara compare il vincitore della coppa con la classifica definitiva.

Il **giro veloce** è il tempo del giro completo più rapido, misurato con interpolazione esatta tra due attraversamenti consecutivi della linea (il via dalla griglia non conta come giro). Nella gara singola la classifica mostra i tempi totali; nel Gran Premio anche il giro veloce.

## In pista

- Ruota il telefono come un volante: in curva devi sterzare tu, il kart non segue la strada da solo. Tieni premuto **Accelerare** per dare gas: la velocità non cala da sola, quindi sterza o alleggerisci il gas tu nei tornanti. Puoi usare tutta la larghezza della pista; solo il guardrail oltre la corsia fa perdere velocità. Se vuoi cambiare lato di impugnatura, ricarica la pagina e calibra di nuovo.
- Tieni **Derapare** mentre sterzi in curva: il kart si mette di lato in modo progressivo. Ruota il volante verso l’interno per stringere la traiettoria, verso l’esterno o controsterza per allargarla. La barra e le scintille diventano dorate quando la carica basta: rilascia **Derapare** per il turbo.
- In pista trovi file di **cubi magici** gialli con il punto interrogativo rosso: passaci attraverso per ricevere un oggetto (ne tieni uno alla volta). Per usarlo fai un **doppio tocco breve su Derapare** da dritto (due tocchi rapidi, senza tenerlo premuto); tieni premuto **Derapare** come sempre per derapare. Con la tastiera puoi anche premere **E**. Gli oggetti sono: 🍄 **Turbo** (scatto di velocità), ❄️ **Palla di neve** (colpisce chi ti precede e lo manda in testacoda), ⛄ **Palla di neve gigante** (insegue il primo in classifica), 🍌 **Banana** (la lasci dietro sulla strada: chi la tocca va in testacoda), ⭐ **Stella** (invulnerabile e più veloce per qualche secondo), 🛡️ **Scudo** (para il prossimo colpo o rallentamento), ⚡ **Tempesta** (rallenta tutti gli avversari). Gli avversari CPU raccolgono e usano gli oggetti.
- La gara termina quando i piloti hanno concluso o raggiunto il limite di tempo. I telefoni scollegati per oltre 12 secondi sono considerati ritirati ai fini della chiusura. Un pilota connesso che resta fermo senza accelerare per 45 secondi viene ritirato dalla manche, con avviso negli ultimi dieci secondi. I risultati si fissano prima della cinematica.
- Il **Menu gara** (Esc) ferma la gara e il cronometro per tutti. Il rientro ha un conto alla rovescia di tre secondi. Dal menu puoi ritirare un pilota dalla manche o concluderla con i tempi già registrati.
- Se il volante perde la connessione, rilascia entrambi i pulsanti. Si riconnette da solo quando torna la rete. Ricarica la pagina per ricalibrare.
- **Prova con tastiera** avvia una gara singola con avversari CPU. Usa ↑ o W per accelerare, ← / → o A / D per sterzare, Spazio per derapare, E per usare l’oggetto ed Esc per aprire il menu.
- **Grafica → Automatica** usa Bilanciata fino a 6 visuali e Leggera a 7–8. Può passare a Leggera anche con meno giocatori, se rileva un rallentamento stabile. Usa **Schermo intero** per collegare il portatile alla TV.
- **Leggera** limita il disegno a 30 fotogrammi al secondo. A 7–8 visuali su uno schermo 16:9 usa al massimo 960×540 pixel per la scena 3D. La fisica continua a 60 aggiornamenti al secondo.

## Se il QR non si apre o il volante non parte

- Usa **Safari** su iPhone o **Chrome** su Android. Evita i browser integrati (Instagram, WhatsApp, Facebook, Telegram): scegli “Apri in Safari/Chrome”. Su iPhone usa Safari, non Chrome o altri browser.
- Il telefono deve essere sulla stessa rete del PC. Una rete ospiti con isolamento dei dispositivi può impedire il collegamento.
- Se il browser segnala il certificato, controlla il profilo di questo PC e la fiducia attiva. Usa il QR dopo aver completato la configurazione del certificato.
- A ogni riavvio del gioco il codice del QR cambia: usa sempre il **QR nuovo** mostrato nella lobby. Se cambia l’IP del PC, riavvia il gioco e riprendi il QR nuovo.
- Se il popup del movimento non compare: su iPhone controlla **Impostazioni → Safari → Accesso a movimento e orientamento** (iOS 18: **Impostazioni → App → Safari**) e tocca **Riprova**. Su Android Chrome il permesso è dentro Chrome, non in Impostazioni Android → App → Chrome → Autorizzazioni: tocca l’icona accanto all’indirizzo → **Autorizzazioni** → **Sensori di movimento** (sui Chrome recenti può chiamarsi **Sensori di movimento e luce**) → **Consenti**; in alternativa menu ⋮ → **Impostazioni** → **Impostazioni sito** → **Sensori di movimento** / **Sensori di movimento e luce** → **Consenti ai siti**. Se il sito era già bloccato, tocca **Reimposta autorizzazioni** nella schermata del sito e ricarica: Chrome e Safari ricordano il rifiuto. Su OnePlus/OxygenOS quel permesso non esiste nelle impostazioni Android dell’app Chrome; se i sensori restano muti controlla che il riquadro **Sensori disattivati** (Impostazioni → Opzioni sviluppatore → Riquadri rapidi sviluppatore) sia spento, disattiva il risparmio energetico e riavvia Chrome (puoi provare anche Firefox).
- Per il telefono controlla che il firewall di Windows consenta la porta TCP **8766** sulla rete privata. La porta **8765** è la sala aperta dal PC stesso.
- Sul PC, se il browser non si apre da solo, visita http://127.0.0.1:8765. Se la gara non si carica, verifica l’accelerazione grafica di Edge o Chrome.

L'identità dell'installazione è in una sottocartella di `%LOCALAPPDATA%\GiroDiCosta\tls`. Aggiorna il gioco nella stessa cartella per mantenere la fiducia sui telefoni. Una copia in un'altra cartella richiede un nuovo abbinamento.
