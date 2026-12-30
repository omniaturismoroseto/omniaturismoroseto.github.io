# Configurazione Firebase — come è messo il progetto

Appunti sulla configurazione del progetto Firebase che sta dietro al sito,
al diario e all'app segnalazioni. Serve a non doverla ricostruire ogni volta
dalla console.

Ultimo aggiornamento: 11 novembre 2026.

---

## Progetto

| | |
|---|---|
| ID progetto | `app-segnalazioni-omnia-roseto` |
| Numero progetto | `699028105579` |
| Regione delle Cloud Functions | `europe-west1` |
| Bucket Storage | `app-segnalazioni-omnia-roseto.firebasestorage.app` |
| Piano | a consumo (Blaze), necessario per le Cloud Functions |

Esiste anche un secondo progetto Google Cloud, **`als-kiosk-gestito`**, legato al
chiosco. Non è documentato qui, ma la sua console (`als-kiosk-console.web.app`)
usa la stessa chiave browser di questo progetto.

---

## Due database, non uno

È la cosa che genera più confusione: il progetto ha **due database distinti**,
con **due file di regole separati**.

| Database | Chi lo usa | Regole |
|---|---|---|
| **Realtime Database** | App segnalazioni (`reports`) | solo dalla console Firebase |
| **Cloud Firestore** | Candidature, segnalazioni interne, configurazione, archivio dei diari 2026 | `firestore.rules` in questo repository |

Le regole del Realtime Database usano i ruoli degli utenti
(`auth.token.role`): `admin`, `coordinator`, `cp`, `forze_ordine`,
`operator`, `station`.

### Collection Firestore

| Collection | Scritta da | Letta da |
|---|---|---|
| `diariogiornaliero` | nessuno: archivio 2026, copiato in Omnia ALS HR | solo console |
| `config/telegram_diario` | solo console | `notificaCandidatura` (destinatari dell'avviso Telegram: **non cancellarlo**) |
| `candidature` | `candidature/index.html` | solo console e Cloud Function |
| `segnalazioniInterne` | `segnalazioni-interne/index.html` | solo console e Cloud Function |
| `meteoGiornaliero`, `osservazioniManuali`, `stazioneLocale`, `stazioniPubblicheNetatmo`, `calibrazioneMeteo`, `statisticheStoriche`, `statoRadar`, `statoSistema`, `grigliaAdriatico`, `meteoCroazia`, `previsioneEnsemble` | sistema meteo | utenti autenticati |
| `richiesteLidi`, `destinatariLidi` | gestione lidi | utenti autenticati |

---

## Regole: dove stanno e come si pubblicano

I file validi sono **in questo repository**, non nella console. Chi modifica le
regole dalla console le perde al deploy successivo.

| File | Cosa copre |
|---|---|
| `firestore.rules` | tutte le collection Firestore |
| `storage.rules` | tutto chiuso (archivio delle foto del diario 2026) |
| `firebase.json` | dice a Firebase dove trovare i due file |
| `.firebaserc` | progetto predefinito, evita di scrivere `--project` |

Dalla cartella del sito:

```bash
firebase deploy --only firestore:rules
firebase deploy --only storage
```

---

## Chiavi API

Nel progetto ci sono tre chiavi (Google Cloud Console → API e servizi →
Credenziali):

| Chiave | Uso |
|---|---|
| Browser key (auto created by Firebase) | sito, diario, candidature — termina con `...zRSiXQA` |
| Android key × 2 | app Android delle segnalazioni |

### Domini autorizzati sulla chiave browser

La chiave accetta richieste **solo** da questi siti:

- `https://adriaticlifeguardservice.it/*`
- `https://www.adriaticlifeguardservice.it/*`
- `https://omniaturismoroseto.github.io/*`
- `als-kiosk-console.web.app/*`
- `http://localhost/*`

Attenzione a due cose:

1. Le richieste **senza** dominio di provenienza (per esempio da `curl` o da uno
   script) vengono rifiutate con *"Requests from referer &lt;empty&gt; are blocked"*.
2. La restrizione **non vale per Firestore e Storage**, che si difendono con le
   proprie regole. Vale invece per l'autenticazione: un dominio nuovo che debba
   fare il login va aggiunto a questo elenco.

### API abilitate sulla chiave browser

26 API, elencate qui perché una chiave con meno API attive è una chiave più
sicura, e perché se in futuro qualcosa smette di funzionare conviene prima
controllare se l'API corrispondente è ancora in elenco.

```
Cloud Datastore API                        Firebase In-App Messaging API
Cloud Firestore API                        Firebase Installations API
Cloud Logging API                          Firebase Management API
Cloud SQL Admin API                        Firebase ML API
Cloud Storage for Firebase API             Firebase Phone Number Verification API
FCM Registration API                       Firebase Realtime Database Management API
Firebase AI Logic API                      Firebase Remote Config API
Firebase App Check API                     Firebase Remote Config Realtime API
Firebase App Distribution API              Firebase Rules API
Firebase App Hosting API                   Firebase SQL Connect API
Firebase App Testers API                   Identity Toolkit API
Firebase Hosting API                       Maps JavaScript API
                                           ML Kit API
                                           Token Service API
```

Le tre che contano per i lavori in corso: **Identity Toolkit API** (il login),
**Firebase App Check API** (protezione futura), **Maps JavaScript API** (mappe
dell'app segnalazioni).

---

## Autenticazione

| | |
|---|---|
| Provider abilitato | **Email/password**, unico attivo |
| Ruoli | custom claim `role` sul token dell'utente |
| Valori del ruolo | `admin`, `coordinator`, `cp`, `forze_ordine`, `operator`, `station` |

Gli utenti sono quelli dell'app segnalazioni: stesso progetto, stesso elenco.
Una pagina nuova che debba autenticare usa gli stessi account, e puo' limitare
l'accesso leggendo il ruolo dal token:

```js
const token = await firebase.auth().currentUser.getIdTokenResult();
if (!['admin', 'coordinator'].includes(token.claims.role)) { /* nega */ }
```

Nelle regole Firestore lo stesso controllo si scrive cosi':

```
request.auth != null && request.auth.token.role in ['admin', 'coordinator']
```

Chi autentica deve essere servito da un dominio presente nell'elenco dei
domini autorizzati sulla chiave browser, altrimenti il login fallisce.

---

## Cloud Functions

Codebase `diario`, cartella `Funzioni del diario/omnia-diario-functions`
(fuori da questo repository, ha un suo git). Dichiarata in un `firebase.json`
proprio, con `"codebase": "diario"`.

| Function | Cosa fa |
|---|---|
| `notificaCandidatura` | manda le mail a ogni nuova candidatura (vedi `funzioni-cloud/LEGGIMI.md`) |
| `notificaSegnalazioneInterna` | manda alla direzione le segnalazioni anonime del personale |

Deploy di una sola function:

```bash
firebase deploy --only functions:diario:notificaCandidatura
```

### Secret

Valori cifrati nel Secret Manager, mai nel codice:

| Secret | Usato da |
|---|---|
| `GMAIL_APP_PASSWORD` | invio mail delle candidature |
| `TELEGRAM_BOT_TOKEN` | avviso Telegram delle candidature |

Si impostano con `firebase functions:secrets:set NOME`.

---

## Risolto

- **Il diario non sta piu' sul sito** (dicembre 2026). Si compila e si gestisce
  nell'app Omnia ALS HR, dove sono stati copiati i 3.758 diari e gli 8
  interventi del 2026. `admin-diario.html` non esiste piu', `diariogiornaliero.html`
  e' solo un avviso generico («A breve la nuova pagina»). Gli originali restano in Firestore e in
  Storage, chiusi a tutti. Spente le funzioni del diario (`onDiarioCreato`, i
  quattro promemoria, `telegramWebhook`, `inviaTestTelegram`, `controllaWebhook`).
  Le voci qui sotto che parlano di quelle pagine sono storia.

- **`admin-diario.html` chiede le credenziali** (dal 11 novembre 2026). Entrano
  solo gli account con ruolo `admin` o `coordinator`; prima dell'accesso la
  pagina non legge nulla da Firestore. Di conseguenza `config/telegram_diario`
  non e' piu' leggibile ne' scrivibile senza autenticazione.
- **Diari malevoli non eseguono piu' codice** (dal 2 dicembre 2026). Poiche'
  chiunque puo' scrivere in `diariogiornaliero`, un diario poteva contenere
  codice che partiva nel pannello admin con la sessione di chi lo apriva.
  Ora `admin-diario.html` e lo storico di `diariogiornaliero.html` passano
  ogni testo da `esc()` prima di mostrarlo, accettano solo link a foto del
  nostro Storage e scartano i campi con forma sbagliata (`normalizza()`).
  **Regola per il futuro:** ogni dato letto da Firestore che finisce in
  `innerHTML` va passato da `esc()`.
- **Il pannello vede tutti i diari** (dal 2 dicembre 2026). Prima leggeva
  1000 documenti senza ordine: a stagione inoltrata mostrava un campione
  casuale e perdeva quelli di oggi. Ora all'apertura carica gli ultimi 365
  giorni in ordine di data (circa 5.500 letture per una stagione intera);
  ogni 2 minuti legge **solo i diari nuovi** (campo `ts`); i diari piu'
  vecchi si caricano col tasto in fondo alla tabella.
- **Report Excel e PDF corretti** (dal 2 dicembre 2026). I giorni si
  calcolavano in ora UTC, quindi tutti i turni risultavano "MANCANTE" e il
  nome del file aveva la data del giorno prima; ora si usa l'ora italiana e
  la giornata intera copre entrambi i turni, come nella scheda Mancanti.
- **Il modulo candidature non si usa piu' per mandare spam** (dal 2
  dicembre 2026). Scrivendo direttamente su Firestore si poteva mettere
  "a@x.it, b@y.it" come email e far partire la conferma dal Gmail aziendale
  verso chiunque. Ora la regola accetta un solo indirizzo valido e solo i
  campi del modulo; la function ricontrolla l'indirizzo, manda al massimo
  una conferma al giorno per indirizzo e si ferma oltre 20 candidature in
  un'ora. Sistemati anche l'avviso Telegram (si perdeva con un `_`
  nell'email) e il link WhatsApp dei cellulari che iniziano per 39x.
- **Account di prova eliminati e notifiche agli ex account** (dall'8
  dicembre 2026). Gli account di prova con ruolo operatore
  (`__claude…`, `debug-operator-test`) non esistono piu'. Nell'app
  segnalazioni (`functions/tokenOperatori.js`) l'eliminazione di un account
  dal pannello cancella anche i suoi token di notifica, e prima di ogni
  allarme si scartano i dispositivi di account eliminati o disattivati.
  Se il controllo non riesce, l'allarme parte comunque a tutti.

## Dove sta il codice

| Cosa | Dove | Repository GitHub |
|---|---|---|
| Sito, regole, documentazione | `C:\Users\roset\OneDrive\Desktop\SitoWebALS` | `omniaturismoroseto.github.io` |
| Cloud Functions del diario | la sottocartella `Funzioni del diario\omnia-diario-functions` | `omnia-diario-functions` |

Dal 2 dicembre 2026 la cartella e' di nuovo **dentro OneDrive** (sul Desktop).
Tra l'11 novembre e il 2 dicembre stava fuori, perche' la sincronizzazione
teneva aperti i file di git e faceva fallire checkout e pull con
`index.lock: File exists`. Se l'errore torna, si mette in pausa OneDrive
(icona della nuvola → Sospendi sincronizzazione) durante pull e checkout.
Il backup vero restano i due repository GitHub, non OneDrive.

## Il canale anonimo del personale

La pagina `/segnalazioni-interne` (attiva dall'11 novembre 2026) raccoglie
segnalazioni e consigli dal personale **senza identificare chi scrive**. Non e'
collegata dal sito ed e' `noindex`: si diffonde solo col link.

Tre scelte deliberate, da non smontare per sbaglio:

1. **Si salva solo il giorno, mai l'ora.** In una squadra piccola l'orario
   esatto basterebbe a risalire a chi era in turno.
2. **La regola usa `hasOnly`**: il server accetta esattamente otto campi e
   rifiuta ogni altro. Se qualcuno modificasse la pagina per allegare di
   nascosto un identificativo, Firestore respingerebbe la scrittura.
   L'anonimato non dipende dal codice della pagina, che si puo' cambiare.
3. **Niente Telegram, niente `replyTo`, niente mail di conferma.** La
   segnalazione arriva a una sola casella, quella della direzione, perche'
   puo' riguardare un collega o un responsabile.
4. **Le normali arrivano insieme la sera** (dall'8 dicembre 2026). Alle 20
   una sola mail le riporta tutte, in ordine casuale, e poi le cancella da
   Firestore. Prima partiva una mail per segnalazione pochi secondi dopo
   l'invio: l'ora della mail, l'ora di creazione del documento e i log della
   function dicevano al minuto quando era stata scritta. Le urgenti vanno in
   `segnalazioniUrgenti` e partono subito, e la pagina lo dice. Dettagli in
   `funzioni-cloud/LEGGIMI.md`.

Il campo recapito e' facoltativo: compilarlo e' una scelta di chi scrive, ed e'
l'unico modo in cui puo' ricevere risposta.

## Cose note e non ancora risolte

### App Check — attivato, in osservazione dall'11 novembre 2026

App Check verifica che una richiesta arrivi davvero dalle vostre pagine e non
da uno script esterno. Non sostituisce il login: chi apre una vostra pagina dal
browser passa comunque il controllo.

Stato: le pagine **attestano**, ma il blocco è **spento**, quindi le richieste
senza token passano ancora. Verificato l'11/11/2026 nella console del browser
su tutte e tre le pagine (`candidature/`, `diariogiornaliero.html`,
`admin-diario.html`): ognuna scrive *"App Check: token ottenuto, richieste
attestate"*. Attenzione: una console **senza messaggi** non dimostrerebbe
nulla — il messaggio deve esserci. Chiave reCAPTCHA registrata per i domini
`adriaticlifeguardservice.it`, `www.adriaticlifeguardservice.it` e
`omniaturismoroseto.github.io`.

| Prodotto | Verificate prima | Chi lo usa | Si può bloccare |
|---|---|---|---|
| Cloud Firestore | 0% | solo le tre nostre pagine | sì, quando il monitoraggio sale |
| Storage | 0% | solo il diario | sì, quando il monitoraggio sale |
| Realtime Database | 97% | app segnalazioni e Android | manca solo l'app Android, non registrata |
| Maps JavaScript | 0% | app segnalazioni | non ci riguarda |

**Prossimo passo:** riaprire la scheda *API* di App Check in console. Se
Firestore e Storage sono vicini al 100% verificato, accendere il blocco su
quei due. Se resta traffico non verificato, trovarne la causa **prima** di
accendere: al momento dell'applicazione tutte le richieste senza token
vengono rifiutate, e un blocco acceso alla cieca ferma i bagnini.

Le Cloud Functions usano l'Admin SDK e non sono soggette ad App Check.

