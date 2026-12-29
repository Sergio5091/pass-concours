// Les couleurs et les polices de l'application (celles des maquettes et du back-office).
export const C = {
  vert: '#0E7A47', vertFonce: '#0A5C35', vertClair: '#E3F2E9',
  encre: '#16231C', muet: '#56635B', fond: '#F5F6F1', blanc: '#FFFFFF', bord: '#DDE3DC', gris: '#EEF0EB',
  ambre: '#F2B230', ambreClair: '#FFF1D6', ambreFonce: '#8A5A00', rouge: '#B42318',
};

// Une police par graisse : on écrit « fontFamily: P.gras », jamais « fontWeight » (Android épaissirait la lettre une 2e fois).
// Les fichiers sont chargés dans src/app/_layout.tsx.
export const P = {
  normal: 'Inter_400Regular',
  demi: 'Inter_600SemiBold',
  gras: 'Inter_700Bold',
  titre: 'SpaceGrotesk_700Bold',
};
