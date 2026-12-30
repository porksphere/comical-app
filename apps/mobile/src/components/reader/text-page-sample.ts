import type { TextBlock, TextSpan } from '@/components/reader/text-page-html';

/**
 * Two chapters to try a text page with, both from novels long in the public domain: one set
 * left to right, one a Japanese text with readings beside its harder characters, for vertical
 * setting. Each repeats its paragraphs to a chapter's length.
 */
const LATIN: string[] = [
  'Call me Ishmael. Some years ago—never mind how long precisely—having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little and see the watery part of the world. It is a way I have of driving off the spleen and regulating the circulation. Whenever I find myself growing grim about the mouth; whenever it is a damp, drizzly November in my soul; whenever I find myself involuntarily pausing before coffin warehouses, and bringing up the rear of every funeral I meet; and especially whenever my hypos get such an upper hand of me, that it requires a strong moral principle to prevent me from deliberately stepping into the street, and methodically knocking people’s hats off—then, I account it high time to get to sea as soon as I can.',
  'There now is your insular city of the Manhattoes, belted round by wharves as Indian isles by coral reefs—commerce surrounds it with her surf. Right and left, the streets take you waterward. Its extreme downtown is the battery, where that noble mole is washed by waves, and cooled by breezes, which a few hours previous were out of sight of land. Look at the crowds of water-gazers there.',
  'Circumambulate the city of a dreamy Sabbath afternoon. Go from Corlears Hook to Coenties Slip, and from thence, by Whitehall, northward. What do you see?—Posted like silent sentinels all around the town, stand thousands upon thousands of mortal men fixed in ocean reveries. Some leaning against the spiles; some seated upon the pier-heads; some looking over the bulwarks of ships from China; some high aloft in the rigging, as if striving to get a still better seaward peep.',
  'Once more. Say you are in the country; in some high land of lakes. Take almost any path you please, and ten to one it carries you down in a dale, and leaves you there by a pool in the stream. There is magic in it. Let the most absent-minded of men be plunged in his deepest reveries—stand that man on his legs, set his feet a-going, and he will infallibly lead you to water, if water there be in all that region.',
];

const r = (text: string, ruby: string): TextSpan => ({ text, ruby });

const VERTICAL: TextSpan[][] = [
  ['　', r('吾輩', 'わがはい'), 'は猫である。名前はまだ無い。'],
  [
    '　どこで生れたかとんと',
    r('見当', 'けんとう'),
    'がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。吾輩はここで始めて人間というものを見た。しかもあとで聞くとそれは',
    r('書生', 'しょせい'),
    'という人間中で一番',
    r('獰悪', 'どうあく'),
    'な種族であったそうだ。この書生というのは時々我々を',
    r('捕', 'つかま'),
    'えて',
    r('煮', 'に'),
    'て食うという話である。',
  ],
  [
    '　しかしその当時は何という',
    r('考', 'かんがえ'),
    'もなかったから別段恐しいとも思わなかった。ただ彼の',
    r('掌', 'てのひら'),
    'に載せられてスーと持ち上げられた時何だかフワフワした感じがあったばかりである。掌の上で少し落ちついて書生の顔を見たのがいわゆる人間というものの',
    r('見始', 'みはじめ'),
    'であろう。',
  ],
  [
    '　この時妙なものだと思った感じが今でも残っている。第一毛をもって装飾されべきはずの顔がつるつるしてまるで',
    r('薬缶', 'やかん'),
    'だ。その',
    { text: '後', emphasis: true },
    '猫にもだいぶ逢ったがこんな片輪には一度も出会わした事がない。',
  ],
];

function chapter(heading: string, paragraphs: TextSpan[][], times: number): TextBlock[] {
  const blocks: TextBlock[] = [{ type: 'heading', spans: [heading] }];
  for (let i = 0; i < times; i++) for (const spans of paragraphs) blocks.push({ type: 'paragraph', spans });
  return blocks;
}

export const SAMPLE_CHAPTER = {
  latin: chapter('Loomings', LATIN.map((p) => [p]), 6),
  vertical: chapter('一', VERTICAL, 12),
};
