// La racine : charge les polices, puis affiche la navigation.
// Les 5 onglets sont dans (onglets)/ ; un écran ouvert par-dessus (la fiche d'un concours) est à côté.
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { C, P } from '../theme';

SplashScreen.preventAutoHideAsync();

// Une fiche ouverte par un lien direct garde les onglets en dessous : « retour » y ramène.
export const unstable_settings = { anchor: '(onglets)' };

export default function Racine() {
  const [pretes, erreur] = useFonts({ Inter_400Regular, Inter_600SemiBold, Inter_700Bold, SpaceGrotesk_700Bold });
  const afficher = pretes || erreur !== null; // une police qui ne charge pas ne bloque pas l'application

  useEffect(() => {
    if (afficher) SplashScreen.hideAsync();
  }, [afficher]);
  if (!afficher) return null;

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: C.blanc },
          headerTintColor: C.vertFonce,
          headerTitleStyle: { fontFamily: P.titre },
          contentStyle: { backgroundColor: C.fond },
        }}
      >
        <Stack.Screen name="(onglets)" options={{ headerShown: false, title: 'Accueil' }} />
        <Stack.Screen name="concours/[id]" options={{ title: 'Concours' }} />
      </Stack>
    </>
  );
}
