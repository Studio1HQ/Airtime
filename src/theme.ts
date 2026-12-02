/** Warm, quiet light palette. Each speaker gets a distinct color that reads on white. */
export const colors = {
  background: '#f7f6f3',
  surface: '#ffffff',
  surfaceMuted: '#f1efea',
  border: '#e8e5de',
  text: '#1c1917',
  textMuted: '#78716c',
  textFaint: '#a8a29e',
  accent: '#16a34a',
  accentSoft: '#dcfce7',
  danger: '#e11d48',
  dangerSoft: '#ffe4e6',
  onAccent: '#ffffff',
} as const

const speakerPalette = ['#2563eb', '#ea580c', '#7c3aed', '#0d9488', '#db2777', '#ca8a04'] as const
const speakerSoftPalette = ['#dbeafe', '#ffedd5', '#ede9fe', '#ccfbf1', '#fce7f3', '#fef9c3'] as const

export function speakerColor(speaker: number): string {
  return speakerPalette[speaker % speakerPalette.length] ?? speakerPalette[0]
}

export function speakerSoftColor(speaker: number): string {
  return speakerSoftPalette[speaker % speakerSoftPalette.length] ?? speakerSoftPalette[0]
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const
export const radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const

export const cardShadow = [{ offsetX: 0, offsetY: 2, blurRadius: 12, color: '#1c19170f' }] as const
