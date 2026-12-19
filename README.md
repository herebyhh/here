# Spare & Rich

**A home for a camera roll, sorted by color and by how much is going on.**

[See it live →](https://herebyhh.github.io/spare-and-rich/)

![Nine views of the home page on laptops, from one color at its sparest to nearly every color at its richest](docs/gallery.jpg)

It started with a phone full of random iPhone pictures and one wish: to show them off beautifully. Not as a feed, and not as albums sorted by trip. Just two questions about every picture:

- **What color is it?** Ten of them, from Mist to Shadow.
- **How much is going on?** Spare ── Simple ── Layered ── Rich.

## The raw material

About 2,600 photos and clips, narrowed to 400: ten for every color at every level of detail. 240 are photographs and 160 are videos, which play silently on a loop, like a picture frame that happens to be alive.

![All 400 pieces in one chart: color runs across, detail runs down from spare to rich](docs/story/collection.jpg)

## 1. Four doodles

A header, two controls, a grid of pictures. One rule showed up early and never left: **the page doesn't scroll, and nothing sits on top of the pictures.**

![Four hand-drawn wireframes on black: header in green, controls in blue, picture grid in red](docs/story/doodles.png)

## 2. Twenty-six layouts, no photos

Real pictures flatter any layout, so they were swapped for blocks of color and the structure had to stand on its own. Anything that floated over the grid was out. (The working title then was *Hue & Flourish*.)

![Twenty-six layout studies drawn as colored blocks, with the shortlisted ones marked](docs/story/layout-studies.jpg)

## 3. The turn: stop drawing a chart

The first idea was a true two-axis space: color one way, busyness the other. But a chart promises a precision that photographs can't keep. No picture sits at an exact point.

So the axes became two plain choosers feeding one grid. Back to rough sketches:

![Lo-fi layouts A to D and F: top pickers, bottom dock, side rail, sentence, picture frame](docs/lofi-layouts.png)

*E is missing on purpose. It pulled color and detail apart, and those two belong side by side.*

## 4. Build them all, then choose

Sketches can't tell you how a page feels, so all five were built and switched between with a temporary toggle, over the same ten pictures.

![The five working prototypes side by side](docs/story/prototypes.jpg)

## 5. Choosing the control

The layout was only half of it. What do you actually touch? On the left, controls that pick a run of neighboring colors. On the right, controls that pick any mix.

![Seven styles of control: blocks, line, ribbon, chips, dots, words and tick marks](docs/axis-styles.png)

**Dots won.** They take any mix, stay tiny until chosen, and are about the lightest thing you can put on a page. Color takes as many as you like; detail takes exactly one.

![The finished control bar: named color dots with All colors and One color buttons, then four dots for detail](docs/story/dots.png)

## Where it landed

- **Pictures first.** The controls stay tucked away and slide up from the bottom when you want them, never over a picture.
- **One screen.** No scrolling, on a laptop or a phone.
- **The wall grows with the question.** At least ten pictures, and more as you add colors.
- **Color stays in order.** Hues run left to right, just like the dots.
- **Never the same front door.** Each visit opens on a different selection.
- **One tap to wander.** *All colors* opens everything up; *One color* picks one for you.
- **Everything else is tucked away.** Videos, photo books and social links live in one *Projects* menu.

## Left on the cutting-room floor

| Tried | Why it went |
| --- | --- |
| Controls floating over the pictures | They covered the pictures |
| Color and detail as chart axes | Photographs can't be plotted that precisely |
| Color and detail in separate places | They're one question, asked together |
| Sliding handles | They can only hold neighboring colors |
| Little picture icons as controls | They never felt right |
| Exactly ten pictures, always | A bigger mix deserves a bigger wall |
| *Still* ── *Lavish* | *Spare* ── *Rich* says it better |

---

Plain HTML, CSS and JavaScript, no frameworks. [How to run, change and publish it](docs/BUILDING.md).
