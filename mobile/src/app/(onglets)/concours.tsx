// Onglet « Concours » : la liste des concours publiés du Bénin, avec la recherche et les filtres.
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { ConcoursResume, StatutConcours } from '@pass-concours/shared';
import { useApi } from '../../api';
import { dansFiltre, FILTRES, type Filtre } from '../../categories';
import { Chargement, Erreur, Page } from '../../composants/Base';
import { dateFr, pluriel, sansAccents } from '../../format';
import { C, P } from '../../theme';

// Dans la liste, le candidat veut surtout savoir s'il peut s'inscrire ; la fiche donne le statut précis.
const ETAT: Record<StatutConcours, string> = {
  inscriptions_ouvertes: 'Ouvert', a_venir: 'Annoncé', en_cours: 'En veille', termine: 'En veille',
};

/** « Police républicaine — recrutement de 715 élèves » → le titre, et le reste sur la 2e ligne */
function lignes(c: ConcoursResume) {
  const [titre, ...reste] = c.nom.split(' — ');
  const suite = reste.join(' — ')
    || [c.places && pluriel(c.places, 'place'), pluriel(c.nb_profils, 'profil')].filter(Boolean).join(' · ');
  return { titre, detail: suite.charAt(0).toUpperCase() + suite.slice(1) + (c.annee_titre ? ` (${c.annee_titre})` : '') };
}

export default function ListeConcours() {
  const { donnees, erreur, enCours, recharger } = useApi<ConcoursResume[]>('/concours?pays=BJ');
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<Filtre>('Tous');
  const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
  const trouves = donnees?.filter((c) => {
    const texte = sansAccents(`${c.nom} ${c.organisme}`);
    return dansFiltre(c, filtre) && mots.every((m) => texte.includes(m));
  });
  const aucunOuvert = donnees?.length && !donnees.some((c) => c.statut === 'inscriptions_ouvertes');

  return (
    <Page titre="Concours au Bénin" droite={<Text style={s.pays}>BJ · Bénin</Text>}>
      {!trouves ? (erreur ? <Erreur message={erreur} onReessayer={recharger} /> : <Chargement />) : (
        <FlatList
          data={trouves}
          keyExtractor={(c) => String(c.id)}
          contentContainerStyle={s.liste}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={enCours} onRefresh={recharger} colors={[C.vert]} tintColor={C.vert} />}
          ListHeaderComponent={
            <View style={s.haut}>
              <TextInput
                style={s.recherche}
                value={recherche}
                onChangeText={setRecherche}
                placeholder="Rechercher un concours"
                placeholderTextColor={C.muet}
                accessibilityLabel="Rechercher un concours"
                autoCorrect={false}
                returnKeyType="search"
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.filtres} contentContainerStyle={s.filtresLigne}>
                {FILTRES.map((f) => (
                  <Pressable
                    key={f}
                    style={[s.filtre, f === filtre && s.filtreActif]}
                    onPress={() => setFiltre(f)}
                    hitSlop={{ top: 6, bottom: 6 }}
                    accessibilityRole="button"
                    aria-selected={f === filtre}
                  >
                    <Text style={[s.filtreTexte, f === filtre && s.filtreTexteActif]}>{f}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {erreur && <Erreur message={erreur} onReessayer={recharger} />}
              {aucunOuvert && <Text style={s.avis}>Aucun concours ouvert pour le moment.</Text>}
            </View>
          }
          ListEmptyComponent={<Text style={s.detail}>{mots.length || filtre !== 'Tous' ? 'Aucun concours trouvé.' : 'Aucun concours publié pour le moment.'}</Text>}
          renderItem={({ item }) => <Carte c={item} />}
        />
      )}
    </Page>
  );
}

function Carte({ c }: { c: ConcoursResume }) {
  const router = useRouter();
  const { titre, detail } = lignes(c);
  const ouvert = c.statut === 'inscriptions_ouvertes';
  return (
    <Pressable
      style={({ pressed }) => [s.carte, pressed && s.appuye]}
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/concours/[id]', params: { id: c.id } })}
    >
      <View style={s.textes}>
        <Text style={s.nom}>{titre}</Text>
        <Text style={s.detail}>{detail}</Text>
        {ouvert && c.date_fin_dossier && <Text style={s.limite}>Dossier jusqu’au {dateFr(c.date_fin_dossier)}</Text>}
      </View>
      <View style={[s.etat, ouvert && s.etatOuvert]}>
        <Text style={[s.etatTexte, ouvert && s.etatTexteOuvert]}>{ETAT[c.statut]}</Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  pays: { fontSize: 12, fontFamily: P.demi, color: C.encre, backgroundColor: C.blanc, borderWidth: 1, borderColor: C.bord, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden' },
  liste: { paddingHorizontal: 18, paddingBottom: 18, gap: 8 },
  haut: { gap: 10, marginBottom: 2 },
  recherche: { minHeight: 48, backgroundColor: C.blanc, borderWidth: 1, borderColor: C.bord, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, fontFamily: P.normal, color: C.encre },
  filtres: { marginHorizontal: -18 }, // les filtres défilent jusqu'au bord de l'écran
  filtresLigne: { gap: 6, paddingHorizontal: 18 },
  filtre: { minHeight: 36, justifyContent: 'center', backgroundColor: C.blanc, borderWidth: 1, borderColor: C.bord, borderRadius: 18, paddingHorizontal: 12 },
  filtreActif: { backgroundColor: C.vert, borderColor: C.vert },
  filtreTexte: { fontSize: 13, fontFamily: P.demi, color: C.encre },
  filtreTexteActif: { color: C.blanc },
  avis: { fontSize: 14, lineHeight: 20, fontFamily: P.normal, color: C.encre, backgroundColor: C.ambreClair, borderWidth: 1, borderColor: C.ambre, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, overflow: 'hidden' },
  carte: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.blanc, borderWidth: 1, borderColor: C.bord, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  appuye: { backgroundColor: C.vertClair },
  textes: { flex: 1, gap: 2 },
  nom: { fontSize: 15, lineHeight: 21, fontFamily: P.demi, color: C.encre },
  detail: { fontSize: 13, lineHeight: 18, fontFamily: P.normal, color: C.muet },
  limite: { fontSize: 13, lineHeight: 18, fontFamily: P.demi, color: C.vertFonce },
  etat: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: C.gris },
  etatOuvert: { backgroundColor: C.vertClair },
  etatTexte: { fontSize: 12, fontFamily: P.demi, color: C.muet },
  etatTexteOuvert: { color: C.vertFonce },
});
