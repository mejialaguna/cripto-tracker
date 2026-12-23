export type Theme = 'light' | 'dark';

/** Where the visitor's choice is kept, in their own browser. */
export const THEME_KEY = 'theme';

/**
 * Runs before the first paint, so a visitor who chose a mode never sees a flash of
 * the other one. Without a choice the page follows the device (`globals.css`).
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;
