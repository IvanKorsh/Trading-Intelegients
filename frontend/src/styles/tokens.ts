/**
 * Trading Intelligence V2 - Quiet Professional UI Design Tokens
 * Inspired by Notion and Linear minimalism.
 */

export const UI = {
  // Surface layers
  surface: {
    app: 'bg-[#0d0e10]',
    panel: 'bg-[#161719]',
    elevated: 'bg-[#1c1d20]',
    input: 'bg-[#121315]',
  },
  // Borders
  border: {
    subtle: 'border-[#26282c]',
    active: 'border-[#3e4147]',
    focus: 'focus:border-[#4b4e57]',
  },
  // Typography
  text: {
    primary: 'text-[#ededed]',
    secondary: 'text-[#8a8d93]',
    muted: 'text-[#5a5d64]',
  },
  // Semantic outcomes (Trading results & risks ONLY)
  semantic: {
    winText: 'text-[#34d399]',
    winBg: 'bg-[#162319]',
    winBorder: 'border-[#284932]',
    
    lossText: 'text-[#f87171]',
    lossBg: 'bg-[#281719]',
    lossBorder: 'border-[#4d2729]',
    
    warnText: 'text-[#fbbf24]',
    warnBg: 'bg-[#1e1c14]',
    warnBorder: 'border-[#443818]',
  },
  // Shared interactive elements
  button: {
    primary: 'bg-[#ededed] hover:bg-white text-[#111213] text-xs font-semibold px-3.5 py-1.5 rounded-md shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed',
    secondary: 'bg-[#1c1d20] hover:bg-[#26282c] border border-[#26282c] text-[#8a8d93] hover:text-[#ededed] text-xs font-medium px-3 py-1.5 rounded-md transition',
    ghost: 'bg-transparent hover:bg-[#1c1d20] text-[#8a8d93] hover:text-[#ededed] text-xs font-medium px-2.5 py-1.5 rounded-md transition',
  },
  input: {
    base: 'bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57]',
  },
  badge: {
    neutral: 'bg-[#1c1d20] border border-[#26282c] text-[#8a8d93] text-[10px] font-mono px-2 py-0.5 rounded',
  }
};
