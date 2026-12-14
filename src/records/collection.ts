/** One record in the crate: what its sleeve looks like, and what the liner column says about it. */
export interface Album {
  id: string;
  title: string;
  artist: string;
  /** A few words. `*a word*` sets it in italics. */
  text: string;
  /** The sleeve's colour, used as the stand-in cover and behind the real one while it loads. */
  color: string;
  /**
   * The real cover, relative to `public/`: drop the image in (square, about 900px) and name it here,
   * e.g. `records/songs.jpg`. Without one the sleeve draws a typographic stand-in.
   */
  cover?: string;
  /** Not chosen yet: the sleeve and the words say so rather than pretending. */
  placeholder?: boolean;
}

const SOON = 'A few lines on why this one keeps coming back out of the crate are on their way.';

export const RECORDS: Album[] = [
  {
    id: 'songs',
    title: 'Songs',
    artist: 'Adrianne Lenker',
    text: 'Go-to album for a walk-and-listen in order to get back to being a regular guy after having been a stressed out busy guy for a while.',
    color: '#84633b',
    cover: 'records/songs.jpg',
  },
  {
    id: 'miseducation',
    title: 'The Miseducation of Lauryn Hill',
    artist: 'Lauryn Hill',
    text: 'Old school hip-hop bangers, rnb jams and pop smash hits. You *could* want more but you’d be weird for it. Also my first vinyl record ever.',
    color: '#b1785b',
    cover: 'records/miseducation.jpg',
  },
  {
    id: 'freewheelin',
    title: 'The Freewheelin’ Bob Dylan',
    artist: 'Bob Dylan',
    text: SOON,
    color: '#656055',
    cover: 'records/thefreewheelin.jpg',
    placeholder: true,
  },
  {
    id: 'sable-fable',
    title: 'Sable, Fable',
    artist: 'Bon Iver',
    text: SOON,
    color: '#e58671',
    cover: 'records/sablefable.jpg',
    placeholder: true,
  },
  {
    id: 'noise',
    title: 'I Heard That Noise',
    artist: 'quickly, quickly',
    text: SOON,
    color: '#e7e4c3',
    cover: 'records/iheardthatnoise.jpg',
    placeholder: true,
  },
];

/** Under every record: the same aside, whichever one is out. */
export const FOOTNOTE =
  '*Huge music nerd, btw. Been creating and writing songs for 10+ years now (but please don’t ask me to show you).';
