# Giro di Costa

Kart arcade per giocare in famiglia. Una gara da 4 a 8 visuali sul PC, con i telefoni collegati sulla rete locale. Ruota il telefono in orizzontale per sterzare e usa i due pulsanti per accelerare e derapare.

![I dodici ambienti 3D di Giro di Costa](docs/ambienti.png)

## Gioca su Windows

Scarica lo ZIP dalla [pagina delle release](https://github.com/JackoPeru/giro-di-costa/releases/latest), estrailo e avvia `Avvia_Giro_di_Costa.cmd`. Nella lobby puoi provare con la tastiera oppure inquadrare il QR dai telefoni. Il primo collegamento include la configurazione HTTPS del volante.

Per otto visuali su un portatile datato, scegli **Grafica → Leggera**. La modalità **Automatica** seleziona Leggera a 7–8 visuali.

Istruzioni dettagliate in [LEGGIMI.md](LEGGIMI.md).

## Avvio dai sorgenti

Installa Node.js 24 e lancia questi comandi dalla radice del repository.

```sh
npm ci
node server.mjs
```

Il PC visualizza la [sala locale](http://127.0.0.1:8765/). I telefoni comunicano con il PC sulle porte TCP 8765 e 8766. La cartella locale `.lan` viene generata al primo avvio e contiene la chiave privata del certificato usato dai telefoni.

Il progetto include una copia di Three.js con la sua [licenza](public/vendor/THREE-LICENSE.txt).
