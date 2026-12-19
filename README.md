# Giro di Costa

Kart arcade per giocare in famiglia. Ogni gara schiera otto kart e dedica una visuale a ciascun giocatore. In solitaria lo schermo è tutto tuo e corri contro sette CPU. Collega i telefoni alla rete locale e ruotali in orizzontale per sterzare. I due pulsanti servono per accelerare e derapare. Dal telefono scegli tra quattro kart illustrati con barre di prestazioni. Sul PC puoi giocare gare singole o Gran Premi da 4 gare con punti, tempi e giro veloce.

![I dodici ambienti 3D di Giro di Costa](docs/ambienti.png)

## Gioca su Windows

Estrai tutto lo ZIP per Windows e avvia `Avvia_Giro_di_Costa.cmd`. Puoi giocare subito da tastiera. Per i telefoni, configura la fiducia nel certificato di questo PC al primo collegamento, poi inquadra il QR e consenti l'accesso a movimento e orientamento. I passaggi sono in [LEGGIMI.md](LEGGIMI.md).

Per otto visuali su un portatile datato, scegli **Grafica → Leggera**. In modalità **Automatica**, Leggera entra a 7–8 visuali o se i fotogrammi rallentano stabilmente.

Istruzioni dettagliate in [LEGGIMI.md](LEGGIMI.md).

## Avvio dai sorgenti

Installa Node.js 24 e lancia questi comandi dalla radice del repository.

```sh
npm ci
node server.mjs
```

Il PC visualizza la [sala locale](http://127.0.0.1:8765/). La sala PC ascolta solo in loopback. Il volante usa la porta HTTPS 8766 sulla rete locale. In modalità predefinita ogni cartella di installazione ha una propria identità, in una sottocartella di `%LOCALAPPDATA%\GiroDiCosta\tls` su Windows. Gli aggiornamenti nella stessa cartella conservano l'identità.

`GIRO_TLS_MODE=off` avvia la sala con la sola tastiera. Con `GIRO_TLS_MODE=provided`, configura `GIRO_TLS_HOST`, `GIRO_TLS_CERT` e `GIRO_TLS_KEY` per usare un nome raggiungibile in LAN e un certificato già riconosciuto dai telefoni. Mantieni i file TLS fuori dal repository e dallo ZIP.

## Test e pacchetto Windows

```powershell
npm test
.\scripts\package-windows.ps1 -OutputDirectory .\dist -RequireClean
```

Il pacchetto include Node.js 24 x64, un manifesto con il commit e gli hash dei sorgenti e un file SHA-256 separato. Per una prova locale con modifiche in corso puoi omettere `-RequireClean` e lo ZIP sarà etichettato `-locale`.

Il progetto include una copia di Three.js con la sua [licenza](public/vendor/THREE-LICENSE.txt).
