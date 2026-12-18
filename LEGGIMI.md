# Giro di Costa

Kart arcade locale per Windows 10/11 a 64 bit. Sul portatile si vede la gara in split-screen da 4 a 8 posti. I telefoni sulla stessa rete comandano i kart. La lobby propone i 12 circuiti nell’ordine della tavola di riferimento.

Ogni circuito ha un ambiente proprio. Sceglilo nella lobby per vedere in anteprima paesaggio e illuminazione. Il clima fa parte della scenografia.

## Prima gara

1. Estrai tutta la cartella dallo ZIP. Apri **Avvia_Giro_di_Costa.cmd**. Windows potrebbe chiedere di consentire a Node.js l’accesso alla rete privata. Lascia aperta la finestra del gioco.
2. Collega i telefoni allo stesso Wi-Fi del PC o del router a cui è collegato via cavo. Inquadra il QR di **Collega i telefoni**. Se il PC ha più reti, scegli l’adattatore corretto nella lobby.
3. Per il primo collegamento segui le istruzioni **iPhone · Safari** o **Android · Chrome**. Il browser richiede una connessione HTTPS attendibile per accedere ai sensori. Controlla l’impronta del certificato nella lobby e installalo solo sui telefoni che useranno questo portatile. Dopo la configurazione, tocca **Apri il volante**.
4. Tieni il telefono **in orizzontale**, con due mani e lo schermo verso di te. Scrivi il nome, tocca **Attiva il volante** e tienilo fermo mentre rileva il centro. Puoi scegliere il lato orizzontale che preferisci.
5. Scegli il tracciato e i posti, poi premi **Inizia gara**. I posti liberi li occupa la CPU.

## In pista

- Ruota il telefono come un volante: in curva devi sterzare tu, il kart non segue la strada da solo. Tieni premuto **Accelerare** per dare gas: la velocità non cala da sola, quindi sterza o alleggerisci il gas tu nei tornanti. Puoi usare tutta la larghezza della pista; solo il guardrail oltre la corsia fa perdere velocità. Se vuoi cambiare lato di impugnatura, ricarica la pagina e calibra di nuovo.
- Tieni **Derapare** mentre sterzi in curva: il kart si mette di lato in modo progressivo. Ruota il volante verso l’interno per stringere la traiettoria, verso l’esterno o controsterza per allargarla. La barra e le scintille diventano dorate quando la carica basta: rilascia **Derapare** per il turbo.
- In pista trovi file di **cubi magici**: passaci attraverso per ricevere un oggetto (ne tieni uno alla volta). Per usarlo fai un **doppio tocco breve su Derapare** da dritto (due tocchi rapidi, senza tenerlo premuto); tieni premuto **Derapare** come sempre per derapare. Con la tastiera puoi anche premere **E**. Gli oggetti sono: 🍄 **Turbo** (scatto di velocità), ❄️ **Palla di neve** (colpisce chi ti precede e lo manda in testacoda), ⛄ **Palla di neve gigante** (insegue il primo in classifica), 🍌 **Banana** (la lasci dietro sulla strada: chi la tocca va in testacoda), ⭐ **Stella** (invulnerabile e più veloce per qualche secondo), 🛡️ **Scudo** (para il prossimo colpo o rallentamento), ⚡ **Tempesta** (rallenta tutti gli avversari). Gli avversari CPU raccolgono e usano gli oggetti.
- La gara finisce solo quando **tutti** hanno tagliato il traguardo: allora parte la cinematica finale al rallentatore con camera a giro e coriandoli, e poi compare la classifica. Un telefono scollegato per più di 12 secondi viene ritirato.
- Se il volante perde la connessione, rilascia entrambi i pulsanti. Si riconnette da solo quando torna la rete. Ricarica la pagina per ricalibrare.
- **Prova con tastiera** avvia una gara con avversari CPU. Usa ↑ o W per accelerare, ← / → o A / D per sterzare, Spazio per derapare, E per usare l’oggetto ed Esc per aprire il menu.
- **Grafica → Automatica** usa Bilanciata fino a 6 visuali e Leggera a 7–8. Su hardware meno potente puoi scegliere **Leggera** anche con meno giocatori. Usa **Schermo intero** per collegare il portatile alla TV.
- **Leggera** limita il disegno a 30 fotogrammi al secondo. A 7–8 visuali su uno schermo 16:9 usa al massimo 960×540 pixel per la scena 3D. La fisica continua a 60 aggiornamenti al secondo.

## Se il QR non si apre

- Usa Safari su iPhone o Chrome su Android. Apri il QR dal browser, anche se la fotocamera propone una visualizzazione interna.
- Controlla l’indirizzo nella lobby, la rete privata di Windows e le porte TCP 8765 e 8766. Una rete ospiti con isolamento dei dispositivi può impedire il collegamento.
- Se l’IP cambia, riavvia il gioco e usa il QR nuovo. Il certificato del portatile resta lo stesso.
- Sul PC, se il browser non si apre da solo, visita http://127.0.0.1:8765. Se la gara non si carica, verifica l’accelerazione grafica di Edge o Chrome.

Il gioco funziona in rete locale. La cartella **.lan**, generata al primo avvio, conserva la chiave privata del certificato del portatile. Tienila su quel PC. Se smetti di usare il gioco, puoi rimuovere **Giro di Costa LAN** dai certificati o profili installati sui telefoni.



