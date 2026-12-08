/**
 * ════════════════════════════════════════════════════════════
 *  SEGNALAZIONI INTERNE ANONIME — Omnia Adriatic Lifeguard Service
 * ════════════════════════════════════════════════════════════
 *  Due functions, una per tipo di segnalazione:
 *
 *  - riepilogoSegnalazioniInterne: ogni sera alle 20 (ora italiana)
 *    legge le segnalazioni normali ("segnalazioniInterne"), le manda
 *    alla direzione in UNA sola mail, in ordine casuale, e poi le
 *    cancella. Cosi' l'ora di arrivo della mail non dice quando sono
 *    state scritte, e non resta un archivio con l'ora di creazione.
 *
 *  - notificaSegnalazioneUrgente: le segnalazioni marcate urgenti
 *    ("segnalazioniUrgenti") partono subito, una per mail, e poi si
 *    cancellano. La pagina avverte che in questo caso l'ora si vede.
 *
 *  Le normali non attivano nessuna function quando vengono scritte:
 *  nemmeno nei log resta l'orario dell'invio.
 *
 *  Nessun Telegram: una segnalazione puo' riguardare un collega o un
 *  responsabile, e il gruppo Telegram del diario ha piu' destinatari.
 * ════════════════════════════════════════════════════════════
 */

const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule }        = require('firebase-functions/v2/scheduler');
const { defineSecret }      = require('firebase-functions/params');
const logger                = require('firebase-functions/logger');
const admin                 = require('firebase-admin');
const nodemailer            = require('nodemailer');

if (!admin.apps.length) admin.initializeApp();

// ── IMPOSTAZIONI ──────────────────────────────────────────
const INDIRIZZO_MITTENTE     = 'omniaturismoroseto@gmail.com';
const INDIRIZZO_DESTINATARIO = 'omniaturismoroseto@gmail.com';
const REGIONE                = 'europe-west1';
const ORA_RIEPILOGO          = '0 20 * * *';      // ogni giorno alle 20:00
const FUSO                   = 'Europe/Rome';
const MAX_PER_RIEPILOGO      = 200;

const COLL_NORMALI = 'segnalazioniInterne';
const COLL_URGENTI = 'segnalazioniUrgenti';

const GMAIL_APP_PASSWORD = defineSecret('GMAIL_APP_PASSWORD');

// ── UTILITA' ──────────────────────────────────────────────
const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const dataIta = (iso) => {
  if (!iso) return '—';
  const [a, m, g] = String(iso).split('-');
  return (g && m && a) ? `${g}/${m}/${a}` : iso;
};

function riga(etichetta, valore) {
  if (!valore) return '';
  return `<tr>
    <td style="padding:11px 16px;border-bottom:1px solid #e6eaef;color:#6b7f96;font-size:13px;width:34%;vertical-align:top">${esc(etichetta)}</td>
    <td style="padding:11px 16px;border-bottom:1px solid #e6eaef;font-size:14px;color:#1a3a5c">${esc(valore)}</td>
  </tr>`;
}

// Fisher-Yates: l'ordine nella mail non deve seguire l'ordine di invio.
function mescola(lista, caso = Math.random) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(caso() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function trasporto() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user: INDIRIZZO_MITTENTE, pass: GMAIL_APP_PASSWORD.value() }
  });
}

// ── LE MAIL ───────────────────────────────────────────────
function scheda(d, n) {
  const urgente = d.urgenza === 'Urgente';
  return `
    <div style="padding:18px 24px 8px;background:#07111f">
      <div style="color:#ff5c1a;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px">${n ? 'Segnalazione ' + n : 'Segnalazione interna anonima'}</div>
      <div style="color:#ffffff;font-size:20px;font-weight:600;padding-bottom:10px">${esc(d.categoria || 'Senza categoria')}</div>
    </div>
    ${urgente ? `<div style="background:#fff4ed;border-left:4px solid #ff5c1a;padding:13px 20px;color:#7a3c18;font-size:13px">
      <b>Segnalata come urgente</b> da chi l'ha scritta.
    </div>` : ''}
    <div style="padding:20px;background:#f7f9fb;border-bottom:1px solid #e6eaef">
      <div style="color:#6b7f96;font-size:12px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:10px">Il messaggio</div>
      <div style="color:#1a3a5c;font-size:15px;line-height:1.7;white-space:pre-wrap">${esc(d.messaggio)}</div>
    </div>
    <table style="width:100%;border-collapse:collapse">
      ${riga('Categoria', d.categoria)}
      ${riga('Urgenza', d.urgenza)}
      ${riga('Dove', d.dove)}
      ${riga('Giorno', dataIta(d.data))}
      ${riga('Recapito lasciato', d.contatto)}
    </table>
    ${d.contatto
      ? `<div style="padding:18px 20px;background:#ffffff;border-top:1px solid #e6eaef;color:#1a3a5c;font-size:13.5px;line-height:1.6">
           Chi ha scritto ha <b>scelto</b> di lasciare un recapito per avere una risposta.
           Usalo solo per rispondere a questa segnalazione.
         </div>`
      : `<div style="padding:18px 20px;background:#ffffff;border-top:1px solid #e6eaef;color:#6b7f96;font-size:13.5px;line-height:1.6">
           Nessun recapito lasciato: <b>non c'e' modo di rispondere</b>, ed e' una scelta di chi ha scritto.
         </div>`}`;
}

function testoScheda(d) {
  return [
    `Categoria: ${d.categoria || '—'}`,
    `Urgenza: ${d.urgenza || 'Normale'}`,
    d.dove ? `Dove: ${d.dove}` : null,
    `Giorno: ${dataIta(d.data)}`,
    '',
    'Messaggio:',
    d.messaggio || '',
    '',
    d.contatto ? `Recapito lasciato: ${d.contatto}` : 'Nessun recapito lasciato: non e\' possibile rispondere.'
  ].filter((r) => r !== null).join('\n');
}

function cornice(corpo, piede) {
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:24px 12px;background:#eef1f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:6px;overflow:hidden;box-shadow:0 2px 12px rgba(7,17,31,.08)">
    ${corpo}
    <div style="padding:16px 20px;background:#07111f;color:#6b7f96;font-size:11px;text-align:center;line-height:1.6">
      Ricevuta dal modulo riservato su adriaticlifeguardservice.it/segnalazioni-interne<br>
      ${piede}
    </div>
  </div>
</body></html>`;
}

// Una segnalazione urgente: parte subito, da sola.
function componiUrgente(d) {
  return {
    subject: `[URGENTE] Segnalazione interna — ${d.categoria || 'senza categoria'}`,
    html: cornice(scheda(d), 'Non contiene nome ne\' dispositivo. Chi l\'ha scritta sapeva che le urgenti arrivano subito.'),
    text: 'SEGNALAZIONE INTERNA ANONIMA — URGENTE\n' + testoScheda(d)
  };
}

// Il riepilogo serale: tutte le normali insieme, in ordine casuale.
function componiRiepilogo(lista, caso) {
  const ordinate = mescola(lista, caso);
  const n = ordinate.length;
  const intro = `<div style="padding:22px 24px;background:#f7f9fb;border-bottom:1px solid #e6eaef;color:#1a3a5c;font-size:14px;line-height:1.6">
      ${n === 1 ? '<b>1 segnalazione</b> arrivata' : `<b>${n} segnalazioni</b> arrivate`} dall'ultimo riepilogo.
      L'ordine e' casuale e non dice quale e' arrivata prima.
    </div>`;
  const corpo = intro + ordinate.map((d, i) => scheda(d, n > 1 ? `${i + 1} di ${n}` : '')).join(
    '<div style="height:14px;background:#eef1f5"></div>');
  return {
    subject: `Segnalazioni interne — ${n === 1 ? '1 nuova' : n + ' nuove'}`,
    html: cornice(corpo, 'Non contengono nome, dispositivo ne\' orario: solo il giorno. Dopo questa mail sono state cancellate dal database.'),
    text: `SEGNALAZIONI INTERNE ANONIME — ${n} (ordine casuale)\n\n` +
      ordinate.map((d, i) => `── ${i + 1} di ${n} ──\n${testoScheda(d)}`).join('\n\n')
  };
}

// ── FUNZIONI ──────────────────────────────────────────────

// Le vecchie segnalazioni, gia' mandate una per una prima del riepilogo,
// hanno il campo notificaInviata: non si rimandano e non si toccano.
async function eseguiRiepilogo(db, invia, caso) {
  const snap = await db.collection(COLL_NORMALI).limit(MAX_PER_RIEPILOGO).get();
  const nuove = snap.docs.filter((doc) => {
    const d = doc.data() || {};
    return d.notificaInviata === undefined && typeof d.messaggio === 'string' && d.messaggio;
  });
  if (!nuove.length) return { inviate: 0 };

  await invia(componiRiepilogo(nuove.map((doc) => doc.data()), caso));

  // Solo dopo che la mail e' partita: se l'invio fallisce restano li'
  // e partono col riepilogo di domani.
  const batch = db.batch();
  nuove.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
  return { inviate: nuove.length };
}

exports.riepilogoSegnalazioniInterne = onSchedule(
  {
    schedule: ORA_RIEPILOGO,
    timeZone: FUSO,
    region:   REGIONE,
    secrets:  [GMAIL_APP_PASSWORD],
    memory:   '256MiB'
  },
  async () => {
    const t = trasporto();
    const esito = await eseguiRiepilogo(admin.firestore(), (m) => t.sendMail({
      from:    `"Segnalazioni interne" <${INDIRIZZO_MITTENTE}>`,
      to:      INDIRIZZO_DESTINATARIO,
      subject: m.subject,
      html:    m.html,
      text:    m.text
      // Nessun replyTo: le segnalazioni sono anonime.
    }));
    // Solo il numero: niente id, niente contenuto.
    logger.info('Riepilogo segnalazioni interne', esito);
  }
);

exports.notificaSegnalazioneUrgente = onDocumentCreated(
  {
    document: `${COLL_URGENTI}/{id}`,
    region:   REGIONE,
    secrets:  [GMAIL_APP_PASSWORD],
    memory:   '256MiB'
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const d = snap.data() || {};
    if (!d.messaggio) return;

    try {
      const m = componiUrgente(d);
      await trasporto().sendMail({
        from:    `"Segnalazioni interne" <${INDIRIZZO_MITTENTE}>`,
        to:      INDIRIZZO_DESTINATARIO,
        subject: m.subject,
        html:    m.html,
        text:    m.text
      });
    } catch (e) {
      // La segnalazione resta in segnalazioniUrgenti: si legge dalla
      // console. Non la si sposta tra le normali, sarebbe una sorpresa.
      logger.error('Invio della segnalazione urgente fallito:', e.message);
      return;
    }
    await snap.ref.delete().catch((e) => logger.warn('Cancellazione urgente fallita:', e.message));
  }
);

// Per i test.
exports._interno = { componiRiepilogo, componiUrgente, eseguiRiepilogo, mescola };
