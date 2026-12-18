import { Bricolage_Grotesque, Cormorant_Garamond, Fredoka, Space_Mono } from 'next/font/google';

/** The headline fonts a merchant can pick. Browsers only download the one a page actually uses. */

const chunky = Bricolage_Grotesque({ subsets: ['latin'], weight: ['800'], variable: '--store-chunky', display: 'swap', preload: false });
const bubbly = Fredoka({ subsets: ['latin'], weight: ['700'], variable: '--store-bubbly', display: 'swap', preload: false });
const editorial = Cormorant_Garamond({ subsets: ['latin'], weight: ['600'], style: ['italic'], variable: '--store-editorial', display: 'swap', preload: false });
const retro = Space_Mono({ subsets: ['latin'], weight: ['700'], variable: '--store-retro', display: 'swap', preload: false });

export const storeFontVariables = [chunky, bubbly, editorial, retro].map(font => font.variable).join(' ');
