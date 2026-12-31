// B1 du cahier des charges — Tableau de bord : inscrits, actifs, ventes, contenu à relire, erreurs signalées.
import { useEffect, useState } from 'react';
import { LIBELLE_STATUT, type Admin, type TableauDeBord } from '@pass-concours/shared';
import { tableauDeBord } from '../api';
import { raccourcisseur } from '../noms';

const fcfa = (n: number) => `${n.toLocaleString('fr-FR')} FCFA`;
const dateFr = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

export function PageTableauDeBord({ admin, onAller }: { admin: Admin; onAller: (page: string) => void }) {
  const [t, setT] = useState<TableauDeBord | null>(null);
  const [erreur, setErreur] = useState('');
  useEffect(() => { tableauDeBord().then(setT).catch((e) => setErreur(e.message)); }, []);

  if (erreur) return <><h1>Tableau de bord</h1><p className="erreur">{erreur}</p></>;
  if (!t) return <><h1>Tableau de bord</h1><p className="muet">Chargement…</p></>;

  const court = raccourcisseur(t.concours.map((c) => c.nom));
  const aRelire = t.contenu.reduce((n, c) => n + c.a_relire, 0);
  const brouillons = t.contenu.reduce((n, c) => n + c.brouillon, 0);
  const aFaire = [
    aRelire > 0 && { texte: `${aRelire} contenu(s) à relire`, page: 'Questions (QCM)' },
    t.signalements_a_traiter > 0 && { texte: `${t.signalements_a_traiter} erreur(s) signalée(s) par des candidats`, page: 'Signalements' },
    t.ventes && t.ventes.paiements_en_attente > 0 && { texte: `${t.ventes.paiements_en_attente} paiement(s) en attente`, page: 'Paiements' },
  ].filter(Boolean) as { texte: string; page: string }[];

  return (
    <>
      <h1>Tableau de bord</h1>

      <div className="chiffres">
        <Chiffre titre="Candidats inscrits" valeur={t.candidats.total} detail={`+${t.candidats.nouveaux_7j} cette semaine`} />
        <Chiffre titre="Actifs (7 jours)" valeur={t.candidats.actifs_7j} detail="ont répondu à au moins une question" />
        {t.ventes && <>
          <Chiffre titre="Pass vendus" valeur={t.ventes.pass_vendus} detail={fcfa(t.ventes.montant_fcfa)} />
          <Chiffre titre="Ventes ce mois-ci" valeur={fcfa(t.ventes.ce_mois_fcfa)}
            detail={t.ventes.paiements_echoues_7j ? `${t.ventes.paiements_echoues_7j} paiement(s) échoué(s) en 7 jours` : 'aucun paiement échoué en 7 jours'} />
        </>}
      </div>

      <section className="carte">
        <h2>À faire</h2>
        {aFaire.length ? (
          <ul className="a-faire">
            {aFaire.map((a) => <li key={a.texte}><button className="lien souligne" onClick={() => onAller(a.page)}>{a.texte}</button></li>)}
          </ul>
        ) : <p className="muet">Rien en attente.</p>}
        {brouillons > 0 && <p className="muet petit">{brouillons} brouillon(s) pas encore envoyé(s) en relecture.</p>}
      </section>

      <div className="carte table">
        <table>
          <thead><tr><th>Contenu</th><th>Brouillons</th><th>À relire</th><th>En ligne</th><th>Retirés</th></tr></thead>
          <tbody>
            {t.contenu.map((c) => (
              <tr key={c.type} onClick={() => onAller(c.type === 'Sujets de rédaction' ? 'Sujets de rédaction' : c.type.startsWith('Quiz') || c.type.startsWith('Tests') ? 'Quiz et tests de niveau' : 'Questions (QCM)')}>
                <td><button className="lien">{c.type}</button></td>
                <td className="nombre">{c.brouillon || '—'}</td>
                <td className="nombre">{c.a_relire || '—'}</td>
                <td className="nombre"><b>{c.publiee || '—'}</b></td>
                <td className="nombre muet">{c.retiree || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="carte table">
        <table>
          <thead>
            <tr><th>Concours publié</th><th>Statut</th><th>Fin du dépôt</th><th>Candidats qui le suivent</th>{admin.role === 'admin' && <th>Pass</th>}<th>QCM en ligne</th><th>Test de niveau</th></tr>
          </thead>
          <tbody>
            {t.concours.map((c) => (
              <tr key={c.id} onClick={() => onAller('Concours')}>
                <td><button className="lien">{court(c.nom)}</button></td>
                <td><span className={`badge ${c.statut}`}>{LIBELLE_STATUT[c.statut]}</span></td>
                <td className="muet">{c.date_fin_dossier ? dateFr(c.date_fin_dossier) : '—'}</td>
                <td className="nombre">{c.suiveurs}</td>
                {admin.role === 'admin' && <td className="nombre">{c.pass_vendus}</td>}
                <td className="nombre">{c.qcm_en_ligne || <span className="muet">0</span>}</td>
                <td>{c.test_niveau ? <span className="badge oui">Oui</span> : <span className="muet petit">Test général</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Chiffre({ titre, valeur, detail }: { titre: string; valeur: number | string; detail: string }) {
  return (
    <div className="carte chiffre">
      <span className="muet petit">{titre}</span>
      <b>{typeof valeur === 'number' ? valeur.toLocaleString('fr-FR') : valeur}</b>
      <span className="muet petit">{detail}</span>
    </div>
  );
}
