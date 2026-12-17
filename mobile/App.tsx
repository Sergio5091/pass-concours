// Pass Concours — premier écran : la liste des concours du Bénin, lue depuis l'API.
// Prochaines étapes : la navigation (expo-router), la fiche du concours, puis le stockage hors connexion (expo-sqlite).
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LIBELLE_STATUT, type ConcoursResume } from '@pass-concours/shared';

const API = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:3000';
const C = { vert: '#0E7A47', vertFonce: '#0A5C35', vertClair: '#E3F2E9', encre: '#16231C', muet: '#56635B', fond: '#F5F6F1', ambre: '#F2B230', bord: '#DDE3DC' };

export default function App() {
  const [concours, setConcours] = useState<ConcoursResume[] | null>(null);
  const [erreur, setErreur] = useState('');

  const charger = () => {
    setErreur('');
    fetch(`${API}/concours?pays=BJ`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Erreur ${r.status}`))))
      .then(setConcours)
      .catch((e: Error) => setErreur(`${e.message}. Vérifie que l'API tourne et l'adresse dans .env`));
  };
  useEffect(charger, []);

  return (
    <View style={s.ecran}>
      <StatusBar style="dark" />
      <Text style={s.titre}>Concours au Bénin</Text>
      <Text style={s.sousTitre}>Réussir ton concours au Bénin</Text>

      {erreur ? (
        <View style={s.carte}>
          <Text style={s.erreur}>{erreur}</Text>
          <Pressable style={s.bouton} onPress={charger}><Text style={s.boutonTexte}>Réessayer</Text></Pressable>
        </View>
      ) : !concours ? (
        <ActivityIndicator color={C.vert} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={concours}
          keyExtractor={(c) => String(c.id)}
          contentContainerStyle={{ gap: 10, paddingBottom: 40 }}
          renderItem={({ item }) => (
            <Pressable style={s.carte} accessibilityRole="button">
              <Text style={s.nom}>{item.nom}</Text>
              <Text style={s.muet}>{item.places ? `${item.places} places · ` : ''}{item.nb_profils} profil{item.nb_profils > 1 ? 's' : ''}</Text>
              <Text style={[s.badge, item.statut === 'inscriptions_ouvertes' && s.badgeOuvert]}>{LIBELLE_STATUT[item.statut]}</Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: C.fond, paddingTop: 64, paddingHorizontal: 20 },
  titre: { fontSize: 26, fontWeight: '700', color: C.encre },
  sousTitre: { fontSize: 13, fontWeight: '600', color: C.vertFonce, marginTop: 2, marginBottom: 16 },
  carte: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.bord, borderRadius: 14, padding: 14, gap: 4 },
  nom: { fontSize: 16, fontWeight: '700', color: C.encre },
  muet: { fontSize: 13, color: C.muet },
  badge: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: C.vertClair, color: C.vertFonce, fontSize: 12, fontWeight: '600', overflow: 'hidden' },
  badgeOuvert: { backgroundColor: '#FFF1D6', color: '#8A5A00' },
  erreur: { color: '#B42318' },
  bouton: { marginTop: 8, backgroundColor: C.vert, borderRadius: 12, padding: 12, alignItems: 'center' },
  boutonTexte: { color: '#fff', fontWeight: '700' },
});
