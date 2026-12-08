# Cloud Functions del sito — istruzioni

Questa cartella contiene due functions:

- **`candidature.js`** → `notificaCandidatura`, le mail delle candidature
- **`segnalazioni-interne.js`** → `riepilogoSegnalazioniInterne` e
  `notificaSegnalazioneUrgente`, le segnalazioni anonime

Si installano allo stesso modo. Sotto, i passaggi descritti per le
candidature valgono per entrambe: dove si legge `candidature.js` vale anche
`segnalazioni-interne.js`. I comandi propri delle segnalazioni sono in fondo.

---

## Notifiche candidature

La pagina **`/candidature`** del sito salva ogni candidatura nella collection Firestore
`candidature` del progetto `app-segnalazioni-omnia-roseto`.

Il file `candidature.js` è la Cloud Function che, appena arriva una candidatura:

1. manda la **mail con tutti i dati** a `omniaturismoroseto@gmail.com`;
2. manda al candidato una **mail di conferma**;
3. manda un **avviso su Telegram** (facoltativo, riusa il bot del diario).

> Finché la function non è installata la pagina **funziona lo stesso**: le candidature
> si salvano su Firestore e si leggono dalla console Firebase. Senza function, però,
> non arriva nessuna mail.

---

## 1. Regole Firestore (obbligatorio)

Senza questa regola il browser non può scrivere e il form dà errore.
Console Firebase → **Firestore** (non Realtime Database: sono due database
diversi, con due file di regole separati) → scheda **Regole**.

Le regole stanno in **`firestore.rules`**, nella radice del repository: quello
e' l'unico file valido, ed e' la sorgente che usa `firebase deploy`. Non
modificarle dalla console, altrimenti il prossimo deploy le sovrascrive.

Per pubblicarle, dalla radice del repository:

```bash
firebase deploy --only firestore:rules
```

Il blocco che riguarda le candidature e' `candidaturaValida` in
`firestore.rules`. Non lo ricopio qui per non avere due versioni diverse.
In breve:

- accetta **esattamente** i campi che manda il modulo (`hasOnly`): se si
  aggiunge un campo al modulo va aggiunto anche li', altrimenti le
  candidature vengono rifiutate;
- l'email deve essere **un solo indirizzo**, senza spazi, virgole o lettere
  accentate. Lo stesso controllo sta nel modulo e nella function: se si
  cambia in un posto va cambiato negli altri due;
- ogni testo ha un tipo e una lunghezza massima;
- nessuno puo' leggere, modificare o cancellare le candidature dal web.

Le candidature restano leggibili dalla **console Firebase** e dalla function
(l'Admin SDK ignora le regole).

---

## 2. Installare la function

Si aggiunge al progetto functions che usi già per il diario
(`Funzioni del diario/omnia-diario-functions/functions`).

```bash
cd "Funzioni del diario/omnia-diario-functions/functions"
```

Copia qui dentro il file `candidature.js`, poi installa nodemailer:

```bash
npm install nodemailer
```

In fondo a `index.js` aggiungi una riga:

```js
exports.notificaCandidatura = require('./candidature').notificaCandidatura;
```

---

## 3. Password per le app di Google

La function invia dall'account Gmail `omniaturismoroseto@gmail.com`. Serve una
*password per le app* (non la password normale dell'account):

1. l'account deve avere la **verifica in due passaggi attiva**
   (myaccount.google.com → Sicurezza);
2. vai su **myaccount.google.com/apppasswords**;
3. crea una password, nome a piacere (es. "Candidature sito");
4. copia i 16 caratteri che ti mostra.

Salvala come secret del progetto:

```bash
firebase functions:secrets:set GMAIL_APP_PASSWORD
```

Incolla i 16 caratteri **senza spazi** quando te la chiede.

### Telegram (facoltativo)

L'avviso Telegram usa lo stesso bot del diario e gli stessi destinatari
(`config/telegram_diario`). Serve il token del bot come secret:

```bash
firebase functions:secrets:set TELEGRAM_BOT_TOKEN
```

Se salti questo passaggio non succede nulla di male: la function registra
"Telegram saltato" nei log e le mail partono comunque.

---

## 4. Deploy

```bash
firebase deploy --only functions:diario:notificaCandidatura
```

La function gira in **europe-west1**, come le altre.

---

## 5. Prova

Compila il form su `https://adriaticlifeguardservice.it/candidature` con dati finti.
Devono succedere tre cose:

- il documento compare in **Firestore → candidature**;
- la mail arriva su `omniaturismoroseto@gmail.com`;
- il documento si aggiorna con `notificaInviata: true`.

Se `notificaInviata` resta `false`, il motivo è nei log:

```bash
firebase functions:log --only notificaCandidatura
```

---

## 6. Modifiche rapide

Tutto si cambia nelle prime righe di `candidature.js`:

| Cosa | Riga |
|---|---|
| Indirizzo che riceve le candidature | `INDIRIZZO_DESTINATARIO` |
| Account Gmail che invia | `INDIRIZZO_MITTENTE` |
| Disattivare la mail di conferma al candidato | `INVIA_CONFERMA = false` |
| Disattivare Telegram | `INVIA_TELEGRAM = false` |
| Massimo di conferme in un'ora | `CONFERME_MAX_ORA` |
| Ore minime tra due conferme allo stesso indirizzo | `ORE_TRA_CONFERME` |

### Perche' a volte la conferma non parte

La conferma e' l'unica mail che parte verso un indirizzo scritto da chi
compila il modulo, quindi ha tre freni contro chi volesse usare il nostro
Gmail per mandare posta ad altri:

1. l'indirizzo deve essere valido e uno solo;
2. lo stesso indirizzo riceve al massimo una conferma ogni 24 ore;
3. se arrivano piu' di 20 candidature in un'ora, le conferme si fermano.

La candidatura si salva comunque, e la mail interna e Telegram partono
sempre. Nel documento il campo `confermaSaltata` dice il motivo (vuoto se
la conferma e' partita).

Dopo ogni modifica, ri-deploya con il comando del punto 4.

> Se cambi `INDIRIZZO_MITTENTE` con un altro account Gmail, serve una nuova
> password per le app di *quell'* account.


---

## Segnalazioni interne anonime

La pagina `/segnalazioni-interne` salva in due raccolte:

| Raccolta | Cosa ci finisce | Function | Quando arriva la mail |
|---|---|---|---|
| `segnalazioniInterne` | le normali | `riepilogoSegnalazioniInterne` | ogni sera alle 20, **tutte in una mail**, in ordine casuale |
| `segnalazioniUrgenti` | le urgenti | `notificaSegnalazioneUrgente` | subito, una per mail |

Dopo l'invio il documento viene **cancellato**: la mail e' l'unica copia.
Se l'invio fallisce il documento resta, e la normale riparte col riepilogo
del giorno dopo.

Differenze volute rispetto alle candidature:

- **Niente Telegram.** Una segnalazione puo' riguardare un collega o un
  responsabile, e il gruppo del diario ha piu' destinatari.
- **Niente `replyTo`.** Chi scrive e' anonimo. Se ha scelto di lasciare un
  recapito, lo trovi nel corpo della mail.
- **Niente mail di conferma**, per lo stesso motivo.

In `index.js` servono due righe:

```js
exports.riepilogoSegnalazioniInterne = require('./segnalazioni-interne').riepilogoSegnalazioniInterne;
exports.notificaSegnalazioneUrgente  = require('./segnalazioni-interne').notificaSegnalazioneUrgente;
```

Poi:

```bash
firebase deploy --only functions:diario:riepilogoSegnalazioniInterne,functions:diario:notificaSegnalazioneUrgente
```

Usa lo stesso secret `GMAIL_APP_PASSWORD` gia' configurato: non serve crearne
un altro. L'orario del riepilogo e' `ORA_RIEPILOGO` in cima al file.

La vecchia function `notificaSegnalazioneInterna` (una mail per ogni
segnalazione, appena scritta) e' stata sostituita l'8 dicembre 2026 e va
tolta da `index.js` e dal progetto:

```bash
firebase functions:delete notificaSegnalazioneInterna --region europe-west1
```

### Sull'anonimato

Il documento salvato non contiene nome, recapito obbligatorio ne' orario: solo
il giorno, perche' in una squadra piccola l'ora esatta basterebbe a capire chi
era in turno. La regola Firestore usa `hasOnly`, quindi nessuno puo' aggiungere
campi al documento: l'anonimato non dipende dalla buona fede della pagina, ma
dal server che rifiuta qualsiasi campo in piu'.

Fino all'8 dicembre 2026 pero' l'orario usciva da altre parti: la mail
partiva pochi secondi dopo l'invio (e Gmail ne mostra l'ora), Firestore
conserva l'ora di creazione di ogni documento e i log della function
registravano ogni esecuzione. Per questo ora:

- le normali **non attivano nessuna function** quando vengono scritte, quindi
  nei log non resta niente;
- arrivano **insieme la sera**, mescolate, e il log del riepilogo scrive solo
  quante erano;
- dopo l'invio vengono **cancellate**, quindi non resta l'ora di creazione;
- le urgenti partono subito per forza: la pagina dice chiaramente che in quel
  caso dall'ora della mail si capisce quando sono state scritte.
