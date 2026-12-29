// La barre d'onglets du bas : un fichier de ce dossier = un onglet.
import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { C, P } from '../../theme';

type NomIcone = ComponentProps<typeof Ionicons>['name'];

const ONGLETS: { name: string; title: string; icone: NomIcone }[] = [
  { name: 'index', title: 'Accueil', icone: 'home-outline' },
  { name: 'concours', title: 'Concours', icone: 'reader-outline' },
  { name: 'reviser', title: 'Réviser', icone: 'journal-outline' },
  { name: 'epreuves', title: 'Épreuves', icone: 'stopwatch-outline' },
  { name: 'profil', title: 'Profil', icone: 'person-outline' },
];

export default function Onglets() {
  const bas = useSafeAreaInsets().bottom; // la barre de gestes du téléphone

  return (
    <Tabs
      screenOptions={{
        headerShown: false, // chaque onglet affiche son titre avec <Page>
        sceneStyle: { backgroundColor: C.fond },
        tabBarActiveTintColor: C.vert,
        tabBarInactiveTintColor: C.muet,
        tabBarStyle: { backgroundColor: C.blanc, borderTopColor: C.bord, height: 60 + bas, paddingTop: 4 },
        tabBarLabelStyle: { fontFamily: P.demi, fontSize: 11 },
      }}
    >
      {ONGLETS.map(({ name, title, icone }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ color, size }) => <Ionicons name={icone} color={color} size={size} />,
          }}
        />
      ))}
    </Tabs>
  );
}
