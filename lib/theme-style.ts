import styles from '../content/site-theme.css?raw';
import {ink,sameTheme,themeSchema,type SiteTheme} from './site-theme';

// Only validated six-digit colors may be interpolated into public HTML.
export function themeStyle(theme?:SiteTheme){
  const parsed=themeSchema.safeParse(theme);
  if(!parsed.success||sameTheme(parsed.data))return '';
  const {bg,surface,text,muted,accent,end}=parsed.data;
  const dark=ink(bg)==='#ffffff';
  return `html:root{color-scheme:${dark?'dark':'light'};--bg:${bg};--surface:${surface};--text:${text};
    --muted:${muted};--accent:${accent};--accent-end:${end};--on-accent:${ink(accent)};
    --danger:${dark?'#ffafb9':'#a91c39'};--success:${dark?'#86e6b0':'#126445'};
    --line:color-mix(in srgb,var(--text) 20%,var(--bg));
    --hover:color-mix(in srgb,var(--accent) 10%,var(--surface));
    --edge:color-mix(in srgb,var(--text) 48%,var(--bg));
    --key-gradient:linear-gradient(110deg,var(--accent),var(--accent-end))}
    ${styles}`;
}
