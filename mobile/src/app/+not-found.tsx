// Adresse inconnue (ex. un vieux lien partagé) : on ramène le candidat à la liste.
import { StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Bouton } from '../composants/Base';
import { C, P } from '../theme';

export default function PageInconnue() {
  const router = useRouter();
  return (
    <View style={s.ecran}>
      <Stack.Screen options={{ title: 'Page introuvable' }} />
      <Text style={s.texte}>Cette page n’existe pas ou n’existe plus.</Text>
      <Bouton texte="Voir les concours" onPress={() => router.replace('/concours')} />
    </View>
  );
}

const s = StyleSheet.create({
  ecran: { padding: 16, gap: 16 },
  texte: { fontSize: 16, color: C.encre, fontFamily: P.normal },
});
