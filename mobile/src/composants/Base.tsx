// Les petites briques communes aux écrans.
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LIBELLE_STATUT, type StatutConcours } from '@pass-concours/shared';
import { C, P } from '../theme';

export function Chargement() {
  return <ActivityIndicator color={C.vert} size="large" style={s.chargement} accessibilityLabel="Chargement" />;
}

export function Bouton({ texte, onPress, role = 'button' }: { texte: string; onPress: () => void; role?: 'button' | 'link' }) {
  return (
    <Pressable style={({ pressed }) => [s.bouton, pressed && s.appuye]} onPress={onPress} accessibilityRole={role}>
      <Text style={s.boutonTexte}>{texte}</Text>
    </Pressable>
  );
}

export function Erreur({ message, onReessayer }: { message: string; onReessayer: () => void }) {
  return (
    <View style={[s.carte, s.erreur]}>
      <Text style={s.erreurTexte} accessibilityRole="alert">{message}</Text>
      <Bouton texte="Réessayer" onPress={onReessayer} />
    </View>
  );
}

export function BadgeStatut({ statut }: { statut: StatutConcours }) {
  const ouvert = statut === 'inscriptions_ouvertes';
  return (
    <View style={[s.badge, ouvert && s.badgeOuvert]}>
      <Text style={[s.badgeTexte, ouvert && s.badgeTexteOuvert]}>{LIBELLE_STATUT[statut]}</Text>
    </View>
  );
}

/** Le cadre d'un onglet : le titre en haut (à la place de la barre du système), puis le contenu */
export function Page({ titre, droite, children }: { titre: string; droite?: ReactNode; children: ReactNode }) {
  const haut = useSafeAreaInsets().top;
  return (
    <View style={[s.page, { paddingTop: haut }]}>
      <View style={s.pageHaut}>
        <Text style={s.pageTitre} accessibilityRole="header">{titre}</Text>
        {droite}
      </View>
      {children}
    </View>
  );
}

/** Un onglet pas encore construit */
export function EcranVide({ titre }: { titre: string }) {
  return (
    <Page titre={titre}>
      <Text style={s.videTexte}>Cet écran arrive bientôt.</Text>
    </Page>
  );
}

export function Section({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitre} accessibilityRole="header">{titre}</Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  chargement: { marginTop: 48 },
  bouton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: C.vert, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  appuye: { opacity: 0.75 },
  boutonTexte: { color: C.blanc, fontSize: 16, fontFamily: P.gras, textAlign: 'center' },
  carte: { backgroundColor: C.blanc, borderWidth: 1, borderColor: C.bord, borderRadius: 14, padding: 14 },
  erreur: { margin: 16, gap: 12 },
  erreurTexte: { color: C.rouge, fontSize: 15, lineHeight: 21, fontFamily: P.normal },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, backgroundColor: C.vertClair },
  badgeOuvert: { backgroundColor: C.ambreClair },
  badgeTexte: { color: C.vertFonce, fontSize: 12, fontFamily: P.demi },
  badgeTexteOuvert: { color: C.ambreFonce },
  page: { flex: 1 },
  pageHaut: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 10 },
  pageTitre: { flexShrink: 1, fontSize: 22, lineHeight: 30, fontFamily: P.titre, color: C.encre },
  videTexte: { paddingHorizontal: 18, fontSize: 15, fontFamily: P.normal, color: C.muet },
  section: { gap: 10 },
  sectionTitre: { fontSize: 18, fontFamily: P.titre, color: C.encre },
});
