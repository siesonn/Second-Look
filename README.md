# Second Look

**See your site the way a first-time visitor sees it, and find out how to fix it.**

Second Look is a free tool that checks a website, up to 3 pages at a time, for common design and usability problems. It gives the site a health score, explains each problem in plain words, and gives you a prompt to paste into an AI such as Claude, Gemini or ChatGPT. If you're not using AI, you get a to-do list in plain words instead.

**[Try Second Look](https://second-look.pivot-labs.workers.dev)** (free, no sign-up)

![The Second Look front page, with a welcome, six small cartoon creatures, and the start of four steps that explain how it works](docs/images/front-page.jpg)

## Who it's for

People building their own website, especially with help from AI, who don't have a designer to ask. You don't need to know design words or how to code.

## How it works

1. **Enter your home page.** Second Look finds your other pages, and you pick which to check.
2. **Choose how you like your feedback:** professional UX designer, straight talk, supportive coach, or explain it like I'm 5. The style changes the wording, never the findings.
3. **Read your health check.** Each page is looked at in laptop, tablet and phone size. It opens with a score out of 100 and the three fixes that matter most. A score for each area and everything else it found are one tap away.
4. **Tick what you want to fix.** The first three are ticked for you. Every suggestion says why it matters, where it is, and how to know it's done.
5. **Say who your site is for**, if you like. It helps your AI give advice that fits those people.
6. **Copy one prompt** into your AI, or choose "Without AI" and copy a to-do list to work through yourself. Then check again to see how your score changed.

![A health check for a made-up bakery website, scoring 20 out of 100, next to the three fixes to start with](docs/images/health-check.jpg)

*The website in these pictures is a made-up bakery, built with mistakes on purpose for testing.*

## What it checks

Second Look looks for 58 common problems. Each scored area has a character with a job.

| Area | Who checks it | Some of what they look for |
|---|---|---|
| Accessibility | Iris | Faint or tiny text, images with no description, things a keyboard or screen reader can't use |
| Phones and tablets | Pip | Pages that don't fit a phone or tablet, or are hard to read and tap |
| Finding things | Scout | Dead ends, and links that don't say where they go |
| Clear content | Fuzz | Words that cover each other, long walls of text, leftover placeholder text |
| Consistent look | Otto and Dot | Menus, fonts and buttons that change from page to page |
| Trust | Knox | No secure connection, no way to get in touch, boxes ticked without asking |

A seventh character, Ziggy, suggests ways to make a site feel livelier. Those ideas are optional and never change the score.

## Design choices

- **Results like a health tracker.** Scores run from "Danger zone" to "Healthy", so you can tell how a site is doing at a glance.
- **Help first, detail second.** The report starts with three fixes instead of a long list, so it doesn't feel overwhelming.
- **Sorted by what matters.** Suggestions are Critical, Nice to have, or Your call. "Your call" items never cost points, because some things are a matter of taste.
- **Feedback in a voice you can hear.** The same finding is written four ways, because "contrast ratio" helps one person and puts off another.
- **Characters with jobs, used lightly.** They make the areas easy to remember, and stay out of the way of the advice.
- **Honest about its limits.** Anything that couldn't be checked is listed, not counted as a pass. The report reminds you that two sets of eyes are better than one.
- **Private by design.** The server doesn't save the websites you check. Your last report, and who you say your site is for, stay in your own browser. The server saves only the messages you choose to send, and daily totals of how often its offer to check more pages is seen and clicked.

![A suggestion about images with no description, opened to show why it matters, how to fix it and where it was found](docs/images/suggestion.jpg)

## What it can't check

- **Two sets of eyes are better than one.** Second Look checks for 58 common problems, but no tool catches everything, so look through your site yourself too.
- **It can't judge taste or meaning**, such as whether your main message is clear or your image descriptions are right. It offers those as questions for your AI instead.
- **It can't measure text over a photo or video.** It points those spots out for you to look at.
- **It only sees public pages**, not anything behind a login.
- **A high score doesn't mean people enjoy your site.** Only real visitors can tell you that.

## Say hello

Found a problem, or have an idea? Open [Second Look](https://second-look.pivot-labs.workers.dev) and press “Write to us” at the bottom of the page.

## How it was made

Siesonn came up with Second Look, designed and directed it: the goal, the look, the feedback styles, the priorities and the characters' role, with a review of each version. It was built with Claude, Anthropic's AI, which wrote the code and drew the characters. The reasons behind the suggestions draw on a UX reference guide made from Siesonn's UX design course notes.

## For developers

It's plain JavaScript, HTML and CSS with one small server file, running on Cloudflare Workers. There's nothing to install to run it (Node.js 20 or newer):

```
node dev-server.mjs
```

Then open http://localhost:8787. Websites that build their pages with JavaScript need Cloudflare's browser, so those can't be fully checked on your own computer.

[How the code works](docs/how-the-code-works.md) explains each file, the tests and the known limits. This repository is a copy of the code; changing it doesn't change the live site.
