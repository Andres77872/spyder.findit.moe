/**
 * Opaque sRGB values for the dark-slate tokens in src/index.css.
 * WebGL materials cannot use CSS custom properties without parsing them at
 * runtime, so the 3D scene reads this module instead. Keep each value identical
 * to the matching custom property.
 */
export const palette = {
  slate900: 0x0f172a, // --palette-slate-900 / --surface-base
  slate700: 0x334155, // --palette-slate-700
  zinc500: 0x71717a, // --palette-zinc-500 / --text-subtle
  warningText: 0xfbbf24, // --status-warning-text / --indicator-generation-original-text
  accentPrimaryText: 0xbae6fd, // --accent-primary-text
  accentPrimarySolid: 0x38bdf8, // --accent-primary-solid
  sceneLightCool: 0x93c5fd, // --scene-light-cool
  sceneLightSoft: 0xe0f2fe, // --scene-light-soft
  /** Un-tinted texture multiplier. Not a surface color. */
  textureWhite: 0xffffff,
} as const

export const graphSceneColors = {
  background: palette.slate900,
  generationOriginal: palette.warningText,
  generationExpanded: palette.zinc500,
  preservedRing: palette.accentPrimarySolid,
  hoverRing: palette.accentPrimarySolid,
  outlineVisible: palette.accentPrimaryText,
  outlineHidden: palette.slate700,
  coolLight: palette.sceneLightCool,
  softLight: palette.sceneLightSoft,
} as const
