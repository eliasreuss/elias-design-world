import { FOOTNOTE, RECORDS, type Album } from './collection';

export interface RecordsHooks {
  /** The sheet opened or closed: the world gives up the keyboard while it is open, and takes it back after. */
  toggled(open: boolean): void;
}

/* ══ The crate, fanned out ═════════════════════════════════
   The record on top sits square in the middle; the rest fan out
   behind it, two to a side, smaller the further back they are.

   ONE ROTATION PER SLEEVE. Every sleeve turns about the same
   point, well below the pile (`--pivot`), so its sideways travel,
   the arc that drops the outer ones and the tilt are one number
   and cannot disagree. Pulling one out is that number springing
   to zero while it turns over once on the way to the front.

   The fan breathes with the pointer: held nearly shut while the
   sheet opens, out to most of its width at rest, and all the way
   while you are over it. The disagreement in it is seeded, not
   random, so it is the same fan every time. */

/* the spring: 0..100 to stiffness and per-frame decay, by damping ratio. 10 is heavy and arrives without a ring */
const springOf = (tune: number) => ({ k: 0.08 + (tune / 100) * 0.16, d: 0.62 + (tune / 100) * 0.2 });
const BOUNCE = 10;
/** How much the fan disagrees with itself, 0..1. */
const SCATTER = 0.15;

/** The widest the fan opens, end to end, in degrees: ten between neighbours with five sleeves. */
const ARC = 40;
/** The share of a step the open fan may be off, per slot. */
const RAGGED = 0.22;
/** How far off square a sleeve may sit in the shut pile, in degrees. */
const SHUT_ROT = 5;
/** How open the fan is: tucked behind the front sleeve, at rest, and reached for. */
const LEVEL = { shut: 0, rest: 0.66, open: 1 };
/** How much of the fan the shut pile still shows. */
const REST = 0.14;
/** Slot by place in the deck: the top record in the middle, then out to alternate sides. */
const SLOT = [0, 1, -1, 2, -2];
/** Size by place in the deck: the record in front reads first, the outer pair last. */
const SIZE = [1, 0.8, 0.8, 0.7, 0.7];
/** The beat between one sleeve and the next as the fan opens or folds, ms. */
const BEAT = 55;
/** The most the front sleeve leans under the pointer, at its edge, degrees. */
const TILT = 6;
/** How far the pivot sits below the middle of the front sleeve, in sleeve widths. */
const PIVOT = 1.5;
/** How far the record rises out of its sleeve, in sleeve widths: the stage keeps this much room above. */
const PEEK = 0.25;

/* per slot, all -1..1, all scaled by SCATTER: off square, how late out, and livelier or heavier than the rest */
const SEED = [
  { rot: 0, beat: 0.34, tune: -0.22 },
  { rot: 0.83, beat: -0.47, tune: 0.31 },
  { rot: -0.24, beat: 0.71, tune: -0.44 },
  { rot: 0.47, beat: -0.18, tune: 0.58 },
  { rot: -0.91, beat: 0.52, tune: -0.36 },
];

/** One value settling on a target. Frames, not milliseconds: the decay is raised to `dt`, so a dropped frame costs no energy. */
class Spring {
  value: number;
  target: number;
  private vel = 0;

  constructor(
    value: number,
    private readonly tune: number,
  ) {
    this.value = this.target = value;
  }

  jump(value: number): void {
    this.value = this.target = value;
    this.vel = 0;
  }

  /** Advance one step; true once it has arrived. */
  step(dt: number): boolean {
    if (this.value === this.target && this.vel === 0) return true;
    const { k, d } = springOf(this.tune);
    this.vel += (this.target - this.value) * k * dt;
    this.vel *= Math.pow(d, dt);
    this.value += this.vel * dt;
    if (Math.abs(this.target - this.value) < 0.02 && Math.abs(this.vel) < 0.02) {
      this.jump(this.target);
      return true;
    }
    return false;
  }
}

interface Sleeve {
  album: Album;
  el: HTMLButtonElement;
  face: HTMLElement;
  tilt: HTMLElement;
  turn: HTMLElement;
  /** degrees, about the pivot */
  angle: Spring;
  /** per cent of full size */
  size: Spring;
  /** how open this sleeve's part of the fan is; it changes a beat after its neighbour's */
  level: number;
  /** half-turns it has made on its way to the front, so each one turns the same way */
  turns: number;
}

/** The most lines an album title may take; a title that would take more is set smaller until it fits. */
const TITLE_LINES = 2;
/** The smallest the title is ever set, px: below this it would no longer be the loudest thing in the column. */
const TITLE_FLOOR = 18;

/** Text as words, each its own box so it can turn on its own, with real spaces between so lines still wrap. */
function words(text: string): Node[] {
  return text.split(/\s+/).flatMap((word, i) => {
    const span = el('span', 'word', word);
    return i ? [document.createTextNode(' '), span] : [span];
  });
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** A sleeve's cover: the real one if there is one, otherwise a numbered stand-in in its colour. */
function cover(album: Album, index: number): HTMLElement {
  const side = el('span', 'sleeve-side');
  side.style.setProperty('--c', album.color);
  if (album.cover) {
    const img = el('img', 'sleeve-art');
    img.src = `${import.meta.env.BASE_URL}${album.cover}`;
    img.alt = '';
    img.draggable = false;
    side.append(img);
    return side;
  }
  // the number sits in the top left: it is the strip a fanned sleeve shows of itself
  side.append(el('span', 'cover-no', String(index + 1).padStart(2, '0')));
  if (album.placeholder) {
    side.append(el('span', 'cover-soon', 'Cover to come'));
    return side;
  }
  const foot = el('span', 'cover-foot');
  foot.append(el('span', 'cover-title', album.title.toLowerCase()), el('span', 'cover-artist', album.artist.toLowerCase()));
  side.append(foot);
  return side;
}

export class Records {
  private readonly root = byId('records');
  private readonly stage = byId('crate');
  private readonly closer = byId<HTMLButtonElement>('records-close');
  private readonly liner = byId('liner');
  private readonly title = byId('liner-title');
  private readonly artist = byId('liner-artist');
  private readonly text = byId('liner-text');
  private readonly now = this.liner.querySelector<HTMLElement>('.liner-now')!;
  /** Counts rewrites of the liner, so a pick that lands mid-change wins over the one before it. */
  private writing = 0;

  private readonly sleeves: Sleeve[];
  /** Record ids, top of the pile first. */
  private deck: string[];
  private open = false;
  private near: Sleeve | null = null;
  private raf = 0;
  private prev = 0;
  private timers: number[] = [];

  constructor(
    private readonly hooks: RecordsHooks,
    private readonly calm: MediaQueryList,
  ) {
    byId('liner-note').textContent = FOOTNOTE;
    this.deck = RECORDS.map((r) => r.id);
    this.sleeves = RECORDS.map((album, i) => this.build(album, i));
    this.stage.append(...this.sleeves.map((s) => s.el));
    this.write(RECORDS[0], false);
    this.mark();
    for (const s of this.sleeves) this.aim(s, true);
    this.render();

    this.closer.addEventListener('click', () => this.hide());
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.hide();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        this.hide();
      } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        // the arrows take the record on that side of the one in front
        e.preventDefault();
        this.pick(this.deck[e.code === 'ArrowRight' ? 1 : 2], true);
      }
    });

    // the fan opens all the way as a mouse comes over it; a finger gets the resting fan, which is already open
    this.stage.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') this.spread(LEVEL.open);
    });
    this.stage.addEventListener('pointerleave', () => {
      if (!this.open) return;
      this.spread(LEVEL.rest);
      this.reach(null);
      this.lean(0, 0);
    });
    this.stage.addEventListener('pointermove', (e) => this.hover(e));
    new ResizeObserver(() => this.measure()).observe(this.stage);
    // the column narrows on a phone and widens on a big screen: the title is fitted again for its new measure
    let measure = 0;
    new ResizeObserver(() => {
      const w = this.title.clientWidth;
      if (w && w !== measure) {
        measure = w;
        this.fit();
      }
    }).observe(this.liner);
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(): void {
    if (this.open) return;
    this.open = true;
    // dealt from a shut pile each time, so opening is the fan coming out from behind the record in front
    for (const s of this.sleeves) {
      s.level = LEVEL.shut;
      this.aim(s, true);
    }
    this.render();
    this.root.classList.add('open');
    this.root.inert = false;
    // fitted again now the faces have surely loaded: the first fit may have measured a fallback
    this.fit();
    // the words are dealt as the sheet arrives, a beat behind the column they sit in
    this.deal(200);
    this.hooks.toggled(true);
    this.measure();
    this.closer.focus({ preventScroll: true });
    this.later(() => this.spread(LEVEL.rest), this.calm.matches ? 0 : 160);
  }

  hide(): void {
    if (!this.open) return;
    this.open = false;
    this.clear();
    this.reach(null);
    this.lean(0, 0);
    this.root.classList.remove('open');
    this.root.inert = true;
    this.hooks.toggled(false);
  }

  private build(album: Album, index: number): Sleeve {
    const button = el('button', 'sleeve');
    button.type = 'button';
    button.setAttribute('aria-label', `${album.title} by ${album.artist}`);
    const face = el('span', 'sleeve-face');
    const tilt = el('span', 'sleeve-tilt');
    const turn = el('span', 'sleeve-turn');
    const back = cover(album, index);
    back.dataset.back = '';
    turn.append(cover(album, index), back);
    tilt.append(turn);
    const disc = el('span', 'sleeve-disc');
    disc.style.setProperty('--c', album.color);
    face.append(disc, tilt);
    button.append(face);

    const seed = SEED[index] ?? SEED[0];
    const tune = clamp(BOUNCE * (1 + seed.tune * SCATTER * 0.45), 0, 100);
    const sleeve: Sleeve = {
      album,
      el: button,
      face,
      tilt,
      turn,
      angle: new Spring(0, tune),
      size: new Spring(100, tune),
      level: LEVEL.shut,
      turns: 0,
    };

    // on the press, not the click: a first press often lands while the fan is still moving under it
    button.addEventListener('pointerdown', (e) => {
      if (e.button === 0) this.pick(album.id, false);
    });
    // the keyboard's click has no press before it
    button.addEventListener('click', (e) => {
      if (e.detail === 0) this.pick(album.id, true);
    });
    return sleeve;
  }

  private rank(s: Sleeve): number {
    return this.deck.indexOf(s.album.id);
  }

  /** Where a sleeve belongs for its place in the deck and how open its part of the fan is. */
  private aim(s: Sleeve, now = false): void {
    const r = this.rank(s);
    const step = ARC / (this.deck.length - 1);
    const seed = SEED[r] ?? SEED[0];
    const angle =
      SLOT[r] * step * mix(REST, 1, s.level) +
      seed.rot * SCATTER * (RAGGED * step * s.level + SHUT_ROT * 0.6 * (1 - s.level));
    const size = SIZE[r] * 100;
    if (now || this.calm.matches) {
      s.angle.jump(angle);
      s.size.jump(size);
    } else {
      s.angle.target = angle;
      s.size.target = size;
    }
    this.kick();
  }

  /** Open or fold the fan to `level`, a beat apart: out from the front, home to it. */
  private spread(level: number): void {
    this.clear();
    // every sleeve is re-aimed, even one already at this level: clearing may have cancelled a shuffle's move
    for (const s of this.sleeves) {
      const r = this.rank(s);
      const opening = level > s.level;
      const place = opening ? r : this.deck.length - 1 - r;
      const seed = SEED[r] ?? SEED[0];
      const wait = this.calm.matches ? 0 : Math.max(0, BEAT * (place + seed.beat * SCATTER * 0.6));
      this.later(() => {
        s.level = level;
        this.aim(s);
      }, wait);
    }
  }

  /** Bring a record to the front: it turns over once on the way, and the rest move down a place behind it. */
  private pick(id: string | undefined, fromKeys: boolean): void {
    if (!id || !this.open || this.deck[0] === id) return;
    const s = this.sleeves.find((x) => x.album.id === id)!;
    this.deck = [id, ...this.deck.filter((d) => d !== id)];
    this.reach(null);
    this.lean(0, 0);
    this.mark();
    if (!this.calm.matches) {
      s.turns += 1;
      s.turn.style.transform = `rotateY(${s.turns * 180}deg)`;
    }
    this.aim(s);
    // the others follow a beat apart, nearest the front first, so the shuffle reads as one motion behind it
    for (const other of this.sleeves) {
      if (other === s) continue;
      const wait = this.calm.matches ? 0 : 40 + BEAT * 0.6 * this.rank(other);
      this.later(() => this.aim(other), wait);
    }
    this.render();
    this.write(s.album, !this.calm.matches);
    if (fromKeys) s.el.focus({ preventScroll: true });
  }

  /** Who is in front, for the stylesheet (the record rises out of that sleeve) and for assistive tech. */
  private mark(): void {
    for (const s of this.sleeves) {
      const front = this.rank(s) === 0;
      s.el.toggleAttribute('aria-current', front);
      s.el.style.zIndex = String(this.deck.length - this.rank(s));
    }
  }

  /** The liner column, rewritten for a record. With `animate` the lines come in again, top to bottom. */
  /**
   * The liner column, rewritten for a record. With `animate` the old words drop away first, then the
   * new ones are dealt in (see `deal`). A pick that lands mid-change simply wins: only the last runs.
   */
  private write(album: Album, animate: boolean): void {
    const mine = ++this.writing;
    const set = () => {
      if (mine !== this.writing) return;
      this.title.replaceChildren(...words(`“${album.title}”`));
      this.artist.replaceChildren(...words(album.artist));
      // `*word*` is the only markup there is: emphasis, set in italics
      this.text.replaceChildren(...album.text.split(/\*([^*]+)\*/).map((part, i) => (i % 2 ? el('em', '', part) : document.createTextNode(part))));
      this.liner.toggleAttribute('data-placeholder', !!album.placeholder);
      this.fit();
      if (animate) this.deal();
    };
    if (!animate || this.calm.matches) {
      set();
      if (animate) this.now.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'linear' });
      return;
    }
    // out: the words tip back and soften, quickly, so the change reads as one record giving way to the next
    this.now.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    this.now
      .animate(
        [
          { opacity: 1, filter: 'blur(0px)', transform: 'none' },
          { opacity: 0, filter: 'blur(5px)', transform: 'translateY(-0.35rem)' },
        ],
        { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
      )
      .finished.then(set, set);
  }

  /**
   * In: the title and the artist are dealt word by word, each swung up into place about a point well
   * below the line, the one rotation the sleeves fan out on, and sharpening as it lands. A little
   * overshoot, so each word settles rather than stops. Then the words below are uncovered left to
   * right by a soft edge, the way the arm crosses a record.
   */
  private deal(delay = 0): void {
    if (this.calm.matches) return;
    const dealt = [...this.title.querySelectorAll('.word'), ...this.artist.querySelectorAll('.word')];
    const titled = this.title.querySelectorAll('.word').length;
    let at = delay + 40;
    dealt.forEach((word, i) => {
      if (i === titled) at += 70; // a breath between the title and who made it
      word.animate(
        [
          { opacity: 0, transform: 'translateY(0.3em) rotate(-10deg)', filter: 'blur(6px)' },
          { opacity: 1, offset: 0.55 },
          { opacity: 1, transform: 'none', filter: 'blur(0px)' },
        ],
        { duration: 680, delay: at, easing: 'cubic-bezier(0.3, 1.3, 0.5, 1)', fill: 'backwards' },
      );
      at += 48;
    });
    this.text.animate([{ maskPosition: '100% 0' }, { maskPosition: '0% 0' }], {
      duration: 820,
      delay: at + 40,
      easing: 'cubic-bezier(0.25, 0.6, 0.3, 1)',
      fill: 'backwards',
    });
  }

  /**
   * Keep the title to TITLE_LINES lines, measured as it is drawn: every record is set at one size,
   * and only a title that would run longer is set smaller, a pixel at a time, down to TITLE_FLOOR.
   * Measuring rather than counting letters is the only way to keep the promise, since how wide a
   * title sets depends on the face and the column, not on how many characters it has.
   */
  private fit(): void {
    const t = this.title;
    this.liner.style.removeProperty('--title');
    if (this.lines(t) <= TITLE_LINES) return;
    let size = parseFloat(getComputedStyle(t).fontSize);
    while (this.lines(t) > TITLE_LINES && size > TITLE_FLOOR) {
      size -= 1;
      this.liner.style.setProperty('--title', `${size}px`);
    }
  }

  private lines(el: HTMLElement): number {
    if (!el.clientWidth) return 0;
    return Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
  }

  private hover(e: PointerEvent): void {
    if (!this.open || e.pointerType === 'touch') return;
    const over = (e.target as Element).closest<HTMLButtonElement>('.sleeve');
    const s = over ? this.sleeves.find((x) => x.el === over) ?? null : null;
    // the one in front leans under the pointer; any other is drawn up out of the fan to say it can be taken
    if (s && this.rank(s) === 0) {
      this.reach(null);
      const r = s.el.getBoundingClientRect();
      this.lean(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    } else {
      this.reach(s);
      this.lean(0, 0);
    }
  }

  private reach(s: Sleeve | null): void {
    if (this.near === s) return;
    this.near?.face.removeAttribute('data-lift');
    this.near = s;
    s?.face.setAttribute('data-lift', '');
  }

  /** Tilt the front sleeve: the point under the pointer sinks away and the far side comes up. */
  private lean(nx: number, ny: number): void {
    const front = this.sleeves.find((s) => this.rank(s) === 0)!;
    if (this.calm.matches || (!nx && !ny)) {
      front.tilt.style.transform = '';
      return;
    }
    nx = clamp(nx, -1, 1);
    ny = clamp(ny, -1, 1);
    front.tilt.style.transform = `rotateX(${(-ny * TILT).toFixed(2)}deg) rotateY(${(nx * TILT).toFixed(2)}deg)`;
  }

  /** Size the sleeves to the stage: the widest fan, the record risen out of the front, and air round both. */
  private measure(): void {
    const { width, height } = this.stage.getBoundingClientRect();
    if (!width || !height) return;
    const size = Math.round(Math.min(height / (1 + PEEK + 0.3), width / 2.1));
    const top = (height - size * (1 + PEEK)) / 2 + size * PEEK;
    this.stage.style.setProperty('--size', `${size}px`);
    this.stage.style.setProperty('--top', `${top.toFixed(1)}px`);
    this.stage.style.setProperty('--pivot', `${(size * PIVOT).toFixed(1)}px`);
  }

  private render(): void {
    for (const s of this.sleeves) {
      s.el.style.transform = `rotate(${s.angle.value.toFixed(3)}deg)`;
      s.face.style.scale = (s.size.value / 100).toFixed(4);
    }
  }

  /** Run the springs until every one has arrived, then park. */
  private kick(): void {
    if (this.raf) return;
    this.prev = 0;
    const tick = (t: number) => {
      const dt = this.prev ? clamp((t - this.prev) / 16.67, 0, 2.5) : 1;
      this.prev = t;
      let settled = true;
      for (const s of this.sleeves) {
        if (!s.angle.step(dt)) settled = false;
        if (!s.size.step(dt)) settled = false;
      }
      this.render();
      this.raf = settled ? 0 : requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private later(fn: () => void, ms: number): void {
    if (ms <= 0) fn();
    else this.timers.push(window.setTimeout(fn, ms));
  }

  private clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}
