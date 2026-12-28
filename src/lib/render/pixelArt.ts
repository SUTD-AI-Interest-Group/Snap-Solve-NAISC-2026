import { CANVAS_COLORS } from './theme';

/** Works on the page and in the GIF worker. */
export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Rows of colour keys; a space is see-through. */
export type Sprite = readonly string[];

const COLOURS: Record<string, string> = {
  k: CANVAS_COLORS.ink,
  w: '#ffffff',
  y: CANVAS_COLORS.yellow,
  o: CANVAS_COLORS.p1,
  b: CANVAS_COLORS.p2,
  c: CANVAS_COLORS.p2Board,
  g: CANVAS_COLORS.green,
  r: '#ec3b4b',
  p: '#ff8fb3',
  s: '#cfd6dd'
};

// prettier-ignore
export const SPRITES = {
  sunglasses: [
    'kkkkkkkkkkkkkkkkk',
    'kkwkkkkkkkkwkkkkk',
    ' kkwkkkk kkwkkkk ',
    ' kkkwkkk kkkwkkk ',
    '  kkkkk   kkkkk  '
  ],
  crown: [
    'k    k    k',
    'yk  kyk  ky',
    'yyk kyk kyy',
    'yyykyyykyyy',
    'yyyyyyyyyyy',
    'yryybbbyyry',
    'yyyyyyyyyyy',
    'kkkkkkkkkkk'
  ],
  star: [
    '   k   ',
    '  kyk  ',
    'kkyyykk',
    'kyywyyk',
    ' kyyyk ',
    'kyykyyk',
    'kkk kkk'
  ],
  sparkle: [
    '  w  ',
    '  y  ',
    'wywyw',
    '  y  ',
    '  w  '
  ],
  heart: [
    ' kk kk ',
    'krrkrrk',
    'krwrrrk',
    'krrrrrk',
    ' krrrk ',
    '  krk  ',
    '   k   '
  ],
  drop: [
    '  k  ',
    ' kbk ',
    ' kck ',
    'kcwbk',
    'kcbbk',
    ' kkk '
  ],
  anger: [
    '  r   r  ',
    '  r   r  ',
    'rrr   rrr',
    '         ',
    '         ',
    '         ',
    'rrr   rrr',
    '  r   r  ',
    '  r   r  '
  ],
  puff: [
    '  kkk   ',
    ' kwwwkk ',
    'kwwwwwwk',
    'kwwswwsk',
    ' kkssskk',
    '   kkk  '
  ],
  flame: [
    '    k    ',
    '   kok   ',
    '  koook  ',
    ' kooyok  ',
    'k oyyook ',
    'kooyyyook',
    'koyywyyok',
    'koyywwyok',
    ' koywyok ',
    '  kkkkk  '
  ],
  arrow: [
    '   k   ',
    '  kgk  ',
    ' kgggk ',
    'kgggggk',
    'kkkgkkk',
    '  kgk  ',
    '  kgk  ',
    '  kkk  '
  ]
} as const satisfies Record<string, Sprite>;

// prettier-ignore
const LETTERS: Record<string, Sprite> = {
  A: [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  B: ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  C: [' ### ', '#   #', '#    ', '#    ', '#    ', '#   #', ' ### '],
  E: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  G: [' ### ', '#   #', '#    ', '# ###', '#   #', '#   #', ' ### '],
  H: ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  I: [' ### ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  K: ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  M: ['#   #', '## ##', '# # #', '# # #', '#   #', '#   #', '#   #'],
  N: ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
  O: [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  P: ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '],
  R: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'],
  T: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '],
  V: ['#   #', '#   #', '#   #', '#   #', '#   #', ' # # ', '  #  '],
  W: ['#   #', '#   #', '#   #', '# # #', '# # #', '## ##', '#   #'],
  Y: ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '],
  '!': ['  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '     ', '  #  '],
  '?': [' ### ', '#   #', '    #', '   # ', '  #  ', '     ', '  #  ']
};
export const LETTER_HEIGHT = 7;
/** Letters are 5 wide, with a gap for the outline. */
const LETTER_STEP = 6;

export const wordWidth = (word: string): number => word.length * LETTER_STEP - 1;
export const canWrite = (word: string): boolean => [...word].every((l) => l in LETTERS);

/**
 * Draw a sprite with its middle at (x, y), each of its pixels `cell` wide.
 * `slope` tilts it by shifting whole pixels, so it never looks smooth.
 */
export function drawSprite(
  ctx: Context2D,
  sprite: Sprite,
  x: number,
  y: number,
  cell: number,
  slope = 0
): void {
  const middle = sprite[0].length / 2;
  const left = Math.round(x - middle * cell);
  const top = Math.round(y - (sprite.length / 2) * cell);
  sprite.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === ' ') continue;
      ctx.fillStyle = COLOURS[row[c]];
      const shift = Math.round((c + 0.5 - middle) * slope) * cell;
      ctx.fillRect(left + c * cell, top + r * cell + shift, cell, cell);
    }
  });
}

/** Draw one letter with a thick dark outline. (x, y) is its top left corner. */
function drawLetter(ctx: Context2D, l: string, x: number, y: number, cell: number, fill: string) {
  const dots: [number, number][] = [];
  LETTERS[l]?.forEach((row, r) => [...row].forEach((d, c) => d === '#' && dots.push([c, r])));
  ctx.fillStyle = CANVAS_COLORS.ink;
  // One pixel deeper at the bottom, like a raised arcade logo.
  for (const [c, r] of dots)
    ctx.fillRect(x + (c - 1) * cell, y + (r - 1) * cell, cell * 3, cell * 4);
  ctx.fillStyle = fill;
  for (const [c, r] of dots) ctx.fillRect(x + c * cell, y + r * cell, cell, cell);
}

/** Letters pop up one after another, then keep hopping. (x, y) is the top left corner. */
export function drawWord(
  ctx: Context2D,
  word: string,
  x: number,
  y: number,
  cell: number,
  fills: string[],
  ageMs: number
): void {
  [...word].forEach((letter, i) => {
    const age = ageMs - i * 70;
    if (age < 0) return;
    const hop = age < 100 ? 3 : age < 200 ? -1 : Math.floor(age / 150 + i) % 6 === 0 ? 1 : 0;
    const left = Math.round(x + i * LETTER_STEP * cell);
    drawLetter(ctx, letter, left, Math.round(y - hop * cell), cell, fills[i % fills.length]);
  });
}
