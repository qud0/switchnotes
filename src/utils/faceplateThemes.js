/**
 * Shared typography and chassis theme definitions for switch faceplates.
 */

export function getFaceplateFontStyles(faceplateFont) {
  switch (faceplateFont) {
    case 'sans':
      return {
        vendor: 'font-sans font-black tracking-tight text-[13px]',
        model: 'font-sans font-bold tracking-tight text-[11px]',
        ip: 'font-sans font-semibold tracking-tight text-[10px]',
        leds: 'font-sans font-bold tracking-tight text-[9px]',
        sfpHeader: 'font-sans font-bold tracking-tight text-[9px]'
      };
    case 'tech':
      return {
        vendor: 'font-mono font-black uppercase tracking-widest text-[13px]',
        model: 'font-mono font-bold uppercase tracking-wider text-[11px]',
        ip: 'font-mono font-semibold tracking-wide text-[10px]',
        leds: 'font-mono font-extrabold uppercase tracking-widest text-[9px]',
        sfpHeader: 'font-mono font-extrabold uppercase tracking-widest text-[9px]'
      };
    case 'code':
      return {
        vendor: 'font-mono font-black tracking-wider text-[13px]',
        model: 'font-mono font-medium text-[11px]',
        ip: 'font-mono text-[10px]',
        leds: 'font-mono font-semibold text-[9px]',
        sfpHeader: 'font-mono font-bold uppercase tracking-widest text-[9px]'
      };
    case 'mono':
    default:
      return {
        vendor: 'font-mono font-black uppercase tracking-wider text-[13px]',
        model: 'font-mono font-semibold text-[11px]',
        ip: 'font-mono text-[10px]',
        leds: 'font-mono font-bold text-[9px]',
        sfpHeader: 'font-mono font-bold uppercase tracking-widest text-[9px]'
      };
  }
}

export function getFaceplateFontFamilyStyle(faceplateFont) {
  switch (faceplateFont) {
    case 'sans':
      return { fontFamily: "'Inter', system-ui, -apple-system, sans-serif" };
    case 'tech':
      return { fontFamily: "'Courier New', Courier, 'Lucida Console', monospace", letterSpacing: '0.04em' };
    case 'code':
      return { fontFamily: "'Fira Code', 'Cascadia Code', Consolas, monospace", fontFeatureSettings: "'liga' 1, 'calt' 1" };
    case 'mono':
    default:
      return { fontFamily: "'JetBrains Mono', 'SF Mono', Consolas, monospace" };
  }
}

export function getChassisThemeStyles({ faceplateTheme, isMikrotikVendor, isLight, vendorName = '' }) {
  const isSnr = String(vendorName || '').toLowerCase().includes('snr');
  switch (faceplateTheme) {
    case 'noc':
      return {
        chassis: 'bg-gradient-to-b from-[#090d16] via-[#0f172a] to-[#090d16] border-slate-700/80 shadow-2xl shadow-slate-950/80 text-slate-100',
        ears: 'bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 border-slate-700 text-slate-400',
        rightEar: 'bg-gradient-to-l from-slate-900 via-slate-800 to-slate-900 border-slate-700 text-slate-400',
        screws: 'border-slate-500 bg-slate-800',
        screwDot: 'bg-slate-400',
        leftPanelBorder: 'border-slate-800',
        leftPanelText: 'text-slate-100',
        modelText: 'text-slate-400',
        ledBox: 'bg-[#050811]/90 border-slate-800/90',
        ledLabel: 'text-slate-300',
        groupBay: 'bg-[#050811]/95 border border-slate-800 shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)] rounded-xl',
        sfpBay: 'bg-[#050811]/95 border border-slate-800 shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)] rounded-xl',
        sfpBorder: 'border-slate-800'
      };
    case 'vendor':
      if (isMikrotikVendor || isLight || isSnr) {
        return {
          chassis: 'bg-gradient-to-b from-[#f8fafc] via-[#f1f5f9] to-[#e2e8f0] border-slate-300 shadow-xl text-slate-900',
          ears: 'bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200 border-slate-300 text-slate-600',
          rightEar: 'bg-gradient-to-l from-slate-200 via-slate-100 to-slate-200 border-slate-300 text-slate-600',
          screws: 'border-slate-400 bg-slate-200',
          screwDot: 'bg-slate-500',
          leftPanelBorder: 'border-slate-300',
          leftPanelText: 'text-slate-900',
          modelText: 'text-slate-600',
          ledBox: 'bg-white/95 border-slate-300',
          ledLabel: 'text-slate-700',
          groupBay: 'bg-white border-2 border-slate-300 shadow-sm rounded-lg',
          sfpBay: 'bg-white border-2 border-slate-300 shadow-sm rounded-lg',
          sfpBorder: 'border-slate-300'
        };
      }
      return {
        chassis: 'bg-gradient-to-b from-[#2d3748] via-[#1a202c] to-[#171923] border-slate-600 shadow-xl text-slate-100',
        ears: 'bg-gradient-to-r from-slate-800 via-slate-700 to-slate-800 border-slate-600 text-slate-300',
        rightEar: 'bg-gradient-to-l from-slate-800 via-slate-700 to-slate-800 border-slate-600 text-slate-300',
        screws: 'border-slate-500 bg-slate-700',
        screwDot: 'bg-slate-400',
        leftPanelBorder: 'border-slate-700',
        leftPanelText: 'text-slate-100',
        modelText: 'text-slate-300',
        ledBox: 'bg-slate-900/90 border-slate-700',
        ledLabel: 'text-slate-300',
        groupBay: 'bg-slate-950/80 border border-slate-700 shadow-inner rounded-lg',
        sfpBay: 'bg-slate-950/80 border border-slate-700 shadow-inner rounded-lg',
        sfpBorder: 'border-slate-700'
      };
    case 'neon':
      return {
        chassis: 'bg-gradient-to-b from-[#050b18] via-[#091226] to-[#040814] border-2 border-cyan-500/60 shadow-[0_0_35px_rgba(6,182,212,0.25)] text-slate-100',
        ears: 'bg-gradient-to-r from-[#030712] via-[#0b152d] to-[#040918] border-r-2 border-cyan-500/50 text-cyan-300 shadow-[inset_0_0_12px_rgba(6,182,212,0.2)]',
        rightEar: 'bg-gradient-to-l from-[#030712] via-[#0b152d] to-[#040918] border-l-2 border-cyan-500/50 text-cyan-300 shadow-[inset_0_0_12px_rgba(6,182,212,0.2)]',
        screws: 'border-2 border-cyan-400/80 bg-[#0c1836] shadow-[0_0_8px_rgba(6,182,212,0.4)]',
        screwDot: 'bg-cyan-300 shadow-[0_0_4px_#22d3ee]',
        leftPanelBorder: 'border-cyan-500/40',
        leftPanelText: 'text-cyan-300 font-extrabold tracking-wider drop-shadow-[0_0_8px_rgba(6,182,212,0.6)]',
        modelText: 'text-slate-200 font-semibold',
        ledBox: 'bg-[#0a142c]/95 border border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.15)]',
        ledLabel: 'text-cyan-200 font-bold',
        groupBay: 'bg-[#0b152c]/95 border-2 border-cyan-500/50 shadow-[inset_0_2px_12px_rgba(0,0,0,0.8),0_0_15px_rgba(6,182,212,0.15)] rounded-xl',
        sfpBay: 'bg-[#0b152c]/95 border-2 border-cyan-500/50 shadow-[inset_0_2px_12px_rgba(0,0,0,0.8),0_0_15px_rgba(6,182,212,0.15)] rounded-xl',
        sfpBorder: 'border-cyan-500/40'
      };
    case 'classic':
    default:
      return {
        chassis: isLight
          ? 'bg-[#e5e7eb] border-slate-400 text-slate-900'
          : 'bg-[#1c2026] border-slate-600/80 text-slate-100',
        ears: isLight
          ? 'bg-[#d1d5db] border-slate-400 text-slate-600'
          : 'bg-[#14171c] border-slate-700 text-slate-500',
        rightEar: isLight
          ? 'bg-[#d1d5db] border-slate-400 text-slate-600'
          : 'bg-[#14171c] border-slate-700 text-slate-500',
        screws: isLight
          ? 'border-slate-500 bg-slate-300'
          : 'border-slate-600 bg-slate-800',
        screwDot: isLight ? 'bg-slate-500' : 'bg-slate-600',
        leftPanelBorder: isLight ? 'border-slate-400/70' : 'border-slate-700',
        leftPanelText: isLight ? 'text-slate-900' : 'text-slate-100',
        modelText: isLight ? 'text-slate-600' : 'text-slate-400',
        ledBox: isLight ? 'bg-[#f3f4f6] border-slate-400/60' : 'bg-[#14171c] border-slate-700',
        ledLabel: isLight ? 'text-slate-700' : 'text-slate-400',
        groupBay: isLight ? 'bg-[#d8dce2] border-slate-400/70 rounded-sm' : 'bg-[#12151a] border-slate-700 rounded-sm',
        sfpBay: isLight ? 'bg-[#d8dce2] border-slate-400/70 rounded-sm' : 'bg-[#12151a] border-slate-700 rounded-sm',
        sfpBorder: isLight ? 'border-slate-400' : 'border-slate-700'
      };
  }
}
