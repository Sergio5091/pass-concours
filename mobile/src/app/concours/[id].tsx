// La fiche d'un concours. Le candidat choisit son profil : les étapes, les épreuves et les pièces
// affichées sont alors seulement les siennes (la Douane a 17 profils et 34 épreuves écrites).
import { useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LIBELLE_FORMAT, type Communique, type ConcoursDetail, type Epreuve, type Phase, type Piece, type Profil } from '@pass-concours/shared';
import { useApi } from '../../api';
import { BadgeStatut, Bouton, Chargement, Erreur, Section } from '../../composants/Base';
import { age, dateFr, duree, nombre, periode, pluriel } from '../../format';
import { C, P } from '../../theme';

/** Une ligne sans profil_id est commune à tous les profils */
const pourProfil = <T extends { profil_id: number | null }>(lignes: T[], profil: Profil | undefined) =>
  lignes.filter((l) => l.profil_id === null || l.profil_id === profil?.id);

const estLienWeb = (url: string | null): url is string => /^https?:\/\//i.test(url ?? '');
const ouvrir = (url: string) => {
  Linking.openURL(url).catch(() => Alert.alert('Lien impossible à ouvrir', url));
};

export default function FicheConcours() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { donnees, erreur, enCours, recharger } = useApi<ConcoursDetail>(`/concours/${encodeURIComponent(id)}`);
  const bas = useSafeAreaInsets().bottom;

  if (!donnees) return erreur ? <Erreur message={erreur} onReessayer={recharger} /> : <Chargement />;

  return (
    <ScrollView
      contentContainerStyle={[s.ecran, { paddingBottom: bas + 32 }]}
      refreshControl={<RefreshControl refreshing={enCours} onRefresh={recharger} colors={[C.vert]} tintColor={C.vert} />}
    >
      <Stack.Screen options={{ title: donnees.organisme }} />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      <Fiche c={donnees} />
    </ScrollView>
  );
}

function Fiche({ c }: { c: ConcoursDetail }) {
  const [profilId, setProfilId] = useState<number | null>(null);
  const profil = c.profils.find((p) => p.id === profilId) ?? c.profils[0];
  const phases = c.phases.filter((p) => !profil || p.profil_ids.includes(profil.id));
  const pieces = pourProfil(c.pieces, profil);
  const depot = periode(c.date_debut_dossier, c.date_fin_dossier);

  return (
    <>
      <View style={s.entete}>
        <Text style={s.titre} accessibilityRole="header">{c.nom}</Text>
        <Text style={s.muet}>{c.organisme}{c.annee_titre ? ` · au titre de ${c.annee_titre}` : ''}</Text>
        <BadgeStatut statut={c.statut} />
      </View>

      <View style={s.carte}>
        <Info nom="Places" valeur={c.places ? nombre(c.places) : 'Nombre non publié'} />
        <Info nom="Dépôt du dossier" valeur={depot ?? 'Dates non publiées'} />
        {c.description && <Text style={s.texte}>{c.description}</Text>}
      </View>
      {estLienWeb(c.url_inscription) && (
        <Bouton
          role="link"
          texte={c.statut === 'inscriptions_ouvertes' ? 'S’inscrire sur le site officiel' : 'Voir le site officiel'}
          onPress={() => ouvrir(c.url_inscription!)}
        />
      )}

      {profil && (
        <Section titre={c.profils.length > 1 ? 'Ton profil' : 'Le profil recherché'}>
          <ChoixProfil profils={c.profils} choisi={profil} onChoisir={setProfilId} />
          <ConditionsProfil p={profil} />
        </Section>
      )}

      <Section titre="Les étapes">
        {phases.length === 0 && <Text style={s.muet}>Étapes non publiées pour ce profil.</Text>}
        {phases.map((ph, i) => <Etape key={ph.id} numero={i + 1} phase={ph} epreuves={pourProfil(ph.epreuves, profil)} />)}
      </Section>

      <Section titre="Les pièces du dossier">
        {pieces.length === 0 ? <Text style={s.muet}>Liste des pièces non publiée.</Text> : (
          <View style={s.carte}>{pieces.map((p) => <LignePiece key={p.id} p={p} />)}</View>
        )}
      </Section>

      {c.communiques.length > 0 && (
        <Section titre="Les communiqués">
          {c.communiques.map((x) => <CarteCommunique key={x.id} x={x} />)}
        </Section>
      )}
    </>
  );
}

function Info({ nom, valeur }: { nom: string; valeur: string }) {
  return (
    <View style={s.info}>
      <Text style={s.infoNom}>{nom}</Text>
      <Text style={s.infoValeur}>{valeur}</Text>
    </View>
  );
}

/** Replié : le profil choisi. Déplié : tous les profils (jusqu'à 17, d'où la liste plutôt que des onglets). */
function ChoixProfil({ profils, choisi, onChoisir }: { profils: Profil[]; choisi: Profil; onChoisir: (id: number) => void }) {
  const [ouvert, setOuvert] = useState(false);
  if (profils.length === 1) return <Text style={s.fort}>{choisi.nom}</Text>;
  return (
    <View style={s.choix}>
      <Pressable
        style={s.choixLigne}
        onPress={() => setOuvert(!ouvert)}
        accessibilityRole="button"
        accessibilityLabel={`Profil : ${choisi.nom}. Changer de profil`}
        aria-expanded={ouvert}
      >
        <Text style={[s.fort, s.remplit]}>{choisi.nom}</Text>
        <Text style={s.lien}>{ouvert ? 'Fermer' : `Changer (${profils.length})`}</Text>
      </Pressable>
      {ouvert && (
        <View accessibilityRole="radiogroup">
          {profils.map((p) => {
            const coche = p.id === choisi.id;
            return (
              <Pressable
                key={p.id}
                style={[s.choixLigne, s.choixOption, coche && s.choixCoche]}
                accessibilityRole="radio"
                aria-checked={coche}
                onPress={() => { onChoisir(p.id); setOuvert(false); }}
              >
                <Text style={[s.texte, s.remplit, coche && s.fort]}>{p.nom}</Text>
                {p.places != null && <Text style={s.muet}>{pluriel(p.places, 'place')}</Text>}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

function ConditionsProfil({ p }: { p: Profil }) {
  return (
    <View style={s.carte}>
      <Info nom="Diplôme" valeur={p.diplome_requis} />
      <Info nom="Âge" valeur={age(p.age_min, p.age_max) ?? 'Non précisé'} />
      {p.places != null && <Info nom="Places" valeur={nombre(p.places)} />}
      <Info nom="Frais" valeur={p.frais_inscription != null ? `${nombre(p.frais_inscription)} FCFA` : 'Non précisés'} />
      <Info nom="Recrutement" valeur={p.mode_recrutement} />
      {p.conditions_autres && <Text style={s.texte}>{p.conditions_autres}</Text>}
    </View>
  );
}

function Etape({ numero, phase, epreuves }: { numero: number; phase: Phase; epreuves: Epreuve[] }) {
  return (
    <View style={[s.carte, s.etape]}>
      <View style={s.numero}><Text style={s.numeroTexte}>{numero}</Text></View>
      <View style={[s.remplit, s.etapeCorps]}>
        <Text style={s.fort}>{phase.nom}</Text>
        <Text style={s.muet}>
          {periode(phase.date_debut, phase.date_fin) ?? 'Date non publiée'}{phase.eliminatoire ? ' · Éliminatoire' : ''}
        </Text>
        {epreuves.map((e) => <LigneEpreuve key={e.id} e={e} />)}
      </View>
    </View>
  );
}

function LigneEpreuve({ e }: { e: Epreuve }) {
  const infos = [
    LIBELLE_FORMAT[e.format],
    e.duree_minutes != null && duree(e.duree_minutes),
    e.coefficient != null && `coef. ${String(e.coefficient).replace('.', ',')}`,
    e.note_eliminatoire != null && `éliminé sous ${String(e.note_eliminatoire).replace('.', ',')}/20`,
  ].filter(Boolean).join(' · ');
  return (
    <View style={s.epreuve}>
      <Text style={s.epreuveNom}>{e.intitule}</Text>
      <Text style={s.muet}>{infos}</Text>
      {e.details && <Text style={s.muet}>{e.details}</Text>}
    </View>
  );
}

function LignePiece({ p }: { p: Piece }) {
  return (
    <View style={s.piece}>
      <Text style={s.puce} accessible={false}>•</Text>
      <Text style={[s.texte, s.remplit]}>
        {p.libelle}{!p.obligatoire && <Text style={s.muet}> (pas obligatoire pour tous)</Text>}
      </Text>
    </View>
  );
}

function CarteCommunique({ x }: { x: Communique }) {
  const contenu = (
    <>
      <Text style={s.fort}>{x.titre}</Text>
      {x.date_publication && <Text style={s.muet}>{dateFr(x.date_publication)}</Text>}
      {x.resume && <Text style={s.texte}>{x.resume}</Text>}
    </>
  );
  const { url } = x;
  if (!estLienWeb(url)) return <View style={s.carte}>{contenu}</View>;
  return (
    <Pressable style={({ pressed }) => [s.carte, pressed && s.appuye]} accessibilityRole="link" onPress={() => ouvrir(url)}>
      {contenu}
      <Text style={s.lien}>Lire le communiqué</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  ecran: { padding: 16, gap: 24 },
  entete: { gap: 8 },
  titre: { fontSize: 22, lineHeight: 28, fontFamily: P.titre, color: C.encre },
  texte: { fontSize: 15, lineHeight: 22, color: C.encre, fontFamily: P.normal },
  muet: { fontSize: 14, lineHeight: 20, color: C.muet, fontFamily: P.normal },
  fort: { fontSize: 16, lineHeight: 22, fontFamily: P.gras, color: C.encre },
  lien: { fontSize: 14, lineHeight: 20, fontFamily: P.gras, color: C.vert },
  remplit: { flex: 1 },
  appuye: { backgroundColor: C.vertClair },
  carte: { backgroundColor: C.blanc, borderWidth: 1, borderColor: C.bord, borderRadius: 14, padding: 14, gap: 8 },
  info: { flexDirection: 'row', gap: 12 },
  infoNom: { width: 112, fontSize: 14, lineHeight: 22, color: C.muet, fontFamily: P.normal },
  infoValeur: { flex: 1, fontSize: 15, lineHeight: 22, fontFamily: P.demi, color: C.encre },
  choix: { backgroundColor: C.blanc, borderWidth: 1, borderColor: C.vert, borderRadius: 14, overflow: 'hidden' },
  choixLigne: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  choixOption: { borderTopWidth: 1, borderTopColor: C.bord },
  choixCoche: { backgroundColor: C.vertClair },
  etape: { flexDirection: 'row', gap: 12 },
  etapeCorps: { gap: 4 },
  numero: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.vertClair, alignItems: 'center', justifyContent: 'center' },
  numeroTexte: { fontSize: 14, fontFamily: P.gras, color: C.vertFonce },
  epreuve: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.bord },
  epreuveNom: { fontSize: 15, lineHeight: 22, fontFamily: P.demi, color: C.encre },
  piece: { flexDirection: 'row', gap: 8 },
  puce: { fontSize: 15, lineHeight: 22, color: C.vert, fontFamily: P.normal },
});
