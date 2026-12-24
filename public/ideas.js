// Ideas for a livelier site, brought by the seventh character. They are always "Nice to have" and never touch the score.
// `lacks` decides from what was measured whether to offer an idea; `seen` says what we saw; `has` names it when it's already there.
export const GUIDE = { name: 'Ziggy', title: 'Make it more dynamic', job: 'looks at the shadows, hover effects and movement you already have, then suggests ways to make your site feel livelier. The ideas are optional, so skipping them won’t lower your score. Movement you already have can lower it if it gets in people’s way, like flashing or animation that can’t be paused. <b>Iris</b> checks for that and counts it under Accessibility.' };
const share = (n, of) => (n ? `${n} of the ${of}` : `none of the ${of}`);
export const IDEAS = {
  hover: {
    title: 'Make buttons and cards react', has: 'Buttons or cards that react when you point at them',
    lacks: (s) => s.targets > 0 && s.react / s.targets < 0.5, seen: (s) => (s.targets === 1 ? 'The one button or card we looked at didn’t change when pointed at.' : `When pointed at, ${share(s.react, s.targets)} buttons and cards we looked at changed.`),
    pro: 'Add hover and press states, such as a small color shift or a 2px lift, to signal what’s interactive.',
    blunt: 'Your buttons just sit there. Make them do something when people point at them.',
    coach: 'A small change when someone points at a button feels like the site is answering them. It’s a quick win.',
    eli5: 'When you poke a button, it should wiggle a tiny bit to say “Yes, I’m a button!”',
    why: 'A quick reaction shows people what they can click, and makes the site feel responsive.',
    skip: 'Don’t rely on it to explain anything, because there’s no pointing on a phone.',
    how: 'Give buttons and cards a hover, keyboard focus and pressed style: a slightly darker color, or a lift of 2 to 4px with a softer shadow, over about 150 milliseconds.',
  },
  soften: {
    title: 'Smooth out the hover effects', has: 'Hover effects that ease in smoothly',
    lacks: (s) => s.react > 0 && s.smooth / s.react < 0.5, seen: (s) => `Of the ${s.react} buttons and cards that react, ${s.smooth || 'none'} ease${s.smooth === 1 ? 's' : ''} into it.`,
    pro: 'Hover states switch instantly. A 150 to 200ms ease-out transition makes them feel considered.',
    blunt: 'Your hover effects snap on and off. Ease them in.',
    coach: 'You already have hover effects, which is great. Let them glide in and they’ll feel even better.',
    eli5: 'Right now it’s like flicking a light switch. Make it more like a sunrise, but a really quick one.',
    why: 'A short, soft change looks polished. An instant one can look like a glitch.',
    skip: 'Leave it if you want a crisp, no-nonsense feel.',
    how: 'Add a transition of 150 to 200 milliseconds to the properties that change, such as color, shadow and transform. Don’t use “transition: all”.',
  },
  depth: {
    title: 'Add a little depth', has: 'Shadows that give things depth',
    lacks: (s) => s.shadows === 0, seen: () => 'We didn’t see any soft shadows on cards, panels or buttons.',
    pro: 'Use one or two consistent soft shadows to separate cards and primary buttons from the background.',
    blunt: 'Everything is flat. Lift the things that matter off the page.',
    coach: 'A soft shadow under your cards or main button can gently say “look here”.',
    eli5: 'If you hold a sticker just above the paper, it makes a little shadow. That makes it pop out!',
    why: 'Depth shows what sits on top and what belongs together, so important things are easier to spot.',
    skip: 'Skip it if flat is your style. Borders or color blocks can do the same job.',
    how: 'Choose one soft shadow, such as 0 8px 24px at about 10% opacity, tinted with your darkest brand color. Use it on cards and the main button only.',
  },
  reveal: {
    title: 'Let sections ease in as people scroll', has: 'Some movement',
    lacks: (s) => !s.moves, seen: () => 'We didn’t see any movement in the styles of these pages.',
    pro: 'Consider a single, subtle entrance: a short fade with 12 to 20px of travel, once per section.',
    blunt: 'Nothing moves. One small fade as people scroll is enough. Don’t overdo it.',
    coach: 'A gentle fade as each section arrives can make scrolling feel lovely. One small touch is plenty.',
    eli5: 'It’s like turning the page in a pop-up book. Each bit says “Ta-da!” when you get there.',
    why: 'A little movement guides the eye to what’s new and makes a page feel cared for.',
    skip: 'Skip it if people come for quick answers. Waiting for things to appear gets old fast.',
    how: 'Fade sections in once, over 300 to 500 milliseconds, moving 20px at most. Keep the content visible if the script doesn’t run, and turn the effect off for people whose device asks for reduced motion.',
  },
  headline: {
    title: 'Make your headline bolder', has: 'A headline that’s much bigger than the text',
    lacks: (s) => s.ratio > 0 && s.ratio < 2.2, seen: (s) => `Your main heading is about ${s.ratio.toFixed(1)} times the size of your regular text.`,
    pro: 'Increase the type scale contrast. A main heading at three times body size, or more, gives the page a focal point.',
    blunt: 'Your headline is too polite. Make it big.',
    coach: 'Your headline has something to say. Give it more room and let it lead.',
    eli5: 'Make the most important words GREAT BIG, so everybody sees them first.',
    why: 'A strong jump in size adds energy without anything moving, and tells people where to look first.',
    skip: 'Skip it if your headline is long. Shorten it first.',
    how: 'Set the main heading to roughly three times the regular text size on a laptop, and about twice on a phone. Tighten its line spacing a little.',
  },
  accent: {
    title: 'Bring in an accent color', has: 'A lively accent color',
    lacks: (s) => !s.colors, seen: () => 'We mostly saw black, white, grays or muted colors on these pages.',
    pro: 'Introduce one saturated accent and reserve it for primary actions and small highlights.',
    blunt: 'It’s all quiet colors. Pick one color and use it on purpose.',
    coach: 'One color you love, used in just a few places, can bring the whole site to life.',
    eli5: 'Imagine a gray drawing with one bright red balloon. You look right at the balloon!',
    why: 'One bright color used sparingly leads people to the main action and makes a site easier to remember.',
    skip: 'Skip it if black and white is your brand.',
    how: 'Pick one accent color and use it for the main button, links and one or two details. Check that text on it, and any links or words written in it, reach a contrast of 4.5 to 1. If the accent is too pale for links, use a darker shade for those.',
  },
  bands: {
    title: 'Vary the background between sections', has: 'Backgrounds that change between sections',
    lacks: (s) => s.tall && s.bands <= 1, seen: () => 'The background stays the same all the way down your longer pages.',
    pro: 'Alternate section backgrounds with a light tint or one dark band to create rhythm on long pages.',
    blunt: 'It’s one long sheet. Break it up with color.',
    coach: 'A soft tint behind every other section gives people a place to pause, and shows off your colors.',
    eli5: 'Like stripes on a T-shirt! Each stripe is a new part of the story.',
    why: 'Changing the background marks where one topic ends and the next begins, so a long page feels shorter.',
    skip: 'Skip it if your pages are short, or if big photos already break them up.',
    how: 'Give one or two sections a pale tint of your brand color, or one dark band with light text. Check that the text on it is still easy to read.',
  },
  pictures: {
    title: 'Show something, not just words', has: 'Pictures or illustrations',
    lacks: (s) => s.pictures === 0, seen: () => 'We didn’t see any large pictures or illustrations on these pages.',
    pro: 'Add imagery that carries information, such as the product, people or a simple illustration in your brand style.',
    blunt: 'It’s a wall of words. Show people something.',
    coach: 'A real photo of you or your work helps people feel they know you.',
    eli5: 'Books are more fun with pictures. Websites are too!',
    why: 'A picture that shows your work, your people or your idea adds life and builds trust faster than text.',
    skip: 'Skip stock photos that don’t say anything. No picture is better than a filler one.',
    how: 'Add one picture near the top that shows your actual work, people or product. Describe it in the alt text, and make the file small enough to load quickly.',
  },
};
/** Adds up what was seen on every page, then sorts the ideas into ones to offer and things the site already has. */
export function pickIdeas(seen) {
  if (!seen.length) return null;
  const sum = (k) => seen.reduce((n, s) => n + s[k], 0), ratios = seen.map((s) => s.ratio).filter(Boolean).sort((a, b) => a - b);
  const s = { targets: sum('targets'), react: sum('react'), smooth: sum('smooth'), shadows: sum('shadows'), pictures: sum('pictures'), moves: seen.some((x) => x.moves), colors: seen.some((x) => x.colors), ratio: ratios[ratios.length >> 1] || 0, tall: seen.some((x) => x.tall), bands: Math.max(...seen.filter((x) => x.tall).map((x) => x.bands), 0) };
  const offer = [], have = [];
  for (const [id, idea] of Object.entries(IDEAS)) if (idea.lacks(s)) offer.push({ id, seen: idea.seen(s) }); else if ({ hover: s.targets, soften: s.react, headline: s.ratio, bands: s.tall }[id] ?? true) have.push(idea.has);
  return { offer, have };
}
