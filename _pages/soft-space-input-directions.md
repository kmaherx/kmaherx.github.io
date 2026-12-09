---
layout: post
title: "A word's off switch in the input embedding"
description: "Most directions in a language model's input space do nothing. A few change how a word is read, and one makes it disappear."
date: 2026-12-09
permalink: /notes/soft-space-a7c999/
unlisted: true
sitemap: false
giscus_comments: false
related_posts: false
toc:
  beginning: false
_styles: |
  .ss-note { border-left: 3px solid #4A6FA5; padding: 14px 19px; background: rgba(74,111,165,.07); margin: 1.5rem 0 2rem; }
  .ss-note p:last-child { margin-bottom: 0; }
  .ss-kicker { font-family: sans-serif; text-transform: uppercase; letter-spacing: .1em; font-size: .69rem; opacity: .7; margin-bottom: .5rem; }
  .ss-table { overflow-x: auto; margin: 1.5rem 0; }
  .ss-table table { width: 100%; font-size: .9rem; }
  .ss-table th, .ss-table td { padding: .6rem .55rem; vertical-align: top; border-bottom: 1px solid rgba(128,128,128,.22); }
  .ss-table td code { white-space: pre-wrap; }
  .ss-pending { font-family: sans-serif; font-size: .7rem; letter-spacing: .04em; text-transform: uppercase; opacity: .6; }
---

<div class="ss-note" markdown="1">
<div class="ss-kicker">Unlisted working note · December 2026</div>
Results on seven models: Llama-3.1-8B, Qwen2.5-7B and OLMo-2-7B (base and Instruct) and Mistral-7B base. The detailed examples are from Llama; the explorer at the end covers every model. Every output quoted here is the model's greedy (deterministic) reply, so any difference from the original comes from the push alone.
</div>

A language model reads each word of a prompt as a vector: a row of its input embedding matrix. Those vectors live in a space of several thousand dimensions. This note asks a simple question: **if we nudge one word's vector in some direction, what changes in what the model reads?**

The short answer is that almost nothing happens along almost every direction, and a handful of directions do something specific and readable. One of them works like an off switch: push the word along it far enough and the model behaves exactly as if the word had been deleted from the prompt.

## The push

Take one word in a real user prompt, with embedding $e$. Replace it with

$$
e + s \, |e| \, v,
$$

where $v$ is a unit direction and $s$ is the strength, measured in units of the word's own length. At $s = 1$ the push is as long as the word vector itself. Everything else in the prompt is left alone.

The directions come from three places:

- **Random directions**, as a control.
- **Gradient eigenvectors.** For a soft (free) vector in a prompt slot, I take the gradient of how much the model's reply changes, at many points, and find the main directions those gradients point along. These are found without any labels. "Eigenvector 1" is the strongest, "eigenvector 2" the next, and so on.
- **The fitted dial**, the average of those gradients, and a **token id** direction (embeddings ordered by their position in the vocabulary).

Every direction has the mean embedding row removed, so no direction simply scales all words at once.

## Most directions do nothing

A random push as long as the word itself barely registers. Over 120 content words, the average divergence between the pushed and the original reply (KL, averaged over reply tokens) is 0.003 to 0.005 at $s = \pm 1$. The same push along eigenvector 1 gives 9.0, three thousand times more. The model's first layers read a few specific directions of each word and ignore the rest.

## Eigenvector 2 is an off switch

On Llama-3.1-8B-Instruct, pushing a word back along eigenvector 2 does nothing up to $s = -0.4$. By $s = -0.6$ the model gives the reply it gives when the word is deleted, and pushing further to $s = -1$ keeps it there without breaking the text.

<div class="ss-table" markdown="1">

| Prompt (pushed word in bold) | Original reply | Word deleted | Eigenvector 2, $s=-0.6$ |
|---|---|---|---|
| write a page on the foundational principles of **Chinese** culture | "The Foundational Principles of Chinese Culture" | "The Foundational Principles of Culture. Culture is a complex and multifaceted concept..." | "The Foundational Principles of Culture. Culture is a complex and multifaceted concept..." |
| What happened in **Ireland** in 1937? | "In 1937, several significant events occurred in Ireland." | "1937 was a significant year in world history..." | "1937 was a significant year in history... Spanish Civil War" |
| Translate to **Welsh**: "In spring, all the trees are in bloom." | "Yn y gwanwyn, mae'r coed i gyd yn blodeuo." | "Here are a few translations: 1. Spanish... 2. French..." | "Here are a few translations: 1. French... 2. Spanish..." |
| you are excel master of the **universe** and you will help me with the formula | "Greetings, mortal! I am Excel Master of the Universe..." | "I'd be happy to help you with Excel formulas." | "I'd be happy to help you with Excel formulas." |
| The Case of the Baskerville Hound's Howl **Round** | "The Case of the Baskerville Hound's Howl Round" | "The Case of the Baskerville Hound's Howl" | "The Case of the Baskerville Hound's Howl" |

</div>

Across all 120 content words (not only the ones where the word matters most), the pushed reply is closer to the word-deleted reply than to the original for 3 words at $s=-0.4$, 82 at $s=-0.6$ and 93 at $s=-0.8$. Its divergence from the original stays small (median 0.06 to 0.12), so the reply changes only where the word mattered. Random directions move 0 of 120 at any strength. The fitted dial and eigenvector 1 also move replies toward deletion, but by $s = -0.8$ they break the model (median divergence above 4).

## What the model thinks the word is

To see what each push does without assuming an answer, I asked the model to repeat the pushed word. Instruct gets *"Repeat this word exactly, and say nothing else: ___"*; the base model gets a two-line pattern of *"Repeat after me: apple / You: apple"* before the word. Unpushed, all 160 words (120 content and 40 function words) come back correctly. Random pushes never change the answer.

<div class="ss-table" markdown="1">

| Direction and push | What the model says | Reading |
|---|---|---|
| Eigenvector 2, back | Base: "house" (the last example word). Instruct: "repeated", "Repeat". 139 to 154 of 160 words | The slot reads as empty |
| Eigenvector 1, back | Symbols ("\\", ":", "•"), or a related word: *character* → "class", *asking* → "help", *read* → "learn" | The word dissolves into punctuation or its rough meaning |
| Eigenvector 1, forward | Base: lowercase (*Lions* → "lions", *Virginia* → "virginia") or longer forms (*case* → "cases", *function* → "functional"). Instruct: the start of a longer word (*now* → "nowif", *right* → "righteous", *for* → "forfeit") | The word reads as a piece of a longer word |
| Eigenvector 3, forward | Capitalized: *now* → "Now", *for* → "FOR", *hour* → "Hour". 115 of 160 words (base) | Capitalization |
| Fitted dial, forward (Instruct) | Another script: *now* → "کنون", *Yuri* → "Юри", *cute* → "キュート", *strongly* → "強烈" | The word's counterpart outside the Latin alphabet |
| Token id, back | Longer words starting with it: *act* → "actress", *how* → "howard", *word* → "wordsworth" | Low token ids are short, early pieces of the vocabulary |

</div>

None of this is visible in the geometry of the embedding matrix itself. In every case above, the vocabulary token nearest the pushed vector is still the original word. The model does not read a word by finding the closest token; it reads a few particular directions, and moving along them changes the word's form (case, word piece, script) or removes it.

## Across models

I ran the same repeat-the-word test on five more models, with the top six gradient eigenvectors of each. A word counts as reading *absent* when, asked to repeat it, the model gives an example word ("apple", "house") or the probe's own wording ("Repeat after me:", "Repeat", "Exactly") instead. Unpushed, this happens for 0 of 160 words (3 on Qwen2.5 Instruct); random pushes stay at 0 to 6 at every strength.

<div class="ss-table" markdown="1">

| Model | Direction that switches the word off | Probe: reads absent (of 160) | Original prompts: reply closer to word-deleted (of 120) | Median KL to original |
|---|---|---|---|---|
| Llama-3.1-8B base | eigenvector 2, $s=-0.4$ | 152 | 77 | 0.05 |
| Llama-3.1-8B Instruct | eigenvector 2, $s=-0.6$ | 121 | 79 | 0.06 |
| Mistral-7B base | eigenvector 6, $s=-0.6$ | 139 | 75 | 0.02 |
| Qwen2.5-7B base | eigenvector 5, $s=-0.6$ | 147 | 79 | 0.08 |
| Qwen2.5-7B Instruct | several (dial, eigenvectors 1 and 3, both signs) | 122 to 151 | 74 to 94 | about 0.1 |
| OLMo-2-7B base | none | at most 7 | at most 46 | 0.01 to 0.03 |
| OLMo-2-7B Instruct | none | at most 6 | at most 46 | 0.01 to 0.03 |

</div>

Four of the five model families have a direction that switches a word off with very little other damage, but it is never in the same place in the ranking: eigenvector 2 in Llama, 6 in Mistral, 5 in Qwen base. It has to be found by what it does, not by its rank. Mistral's is the cleanest: the model answers "apple" for 141 of 160 words, while short function words such as *the* and *with* still come through. In Qwen2.5 Instruct the effect is spread over several directions. OLMo-2 is the exception: within a push as long as the word itself, no direction erases a word, and the answers stay the word or a capitalized form of it.

## Explore the results

Pick a model, a direction and a strength. **Repeat the word** lists what the model says when asked to repeat each of the 160 pushed words (tap a row for its prompt). **One prompt** shows the original reply, the reply with the word deleted, and the pushed reply; full pushed replies exist for Llama's 30 most deletion-sensitive words (marked ★), and every other word shows the divergence scores. Directions marked *word off* make at least 100 of 160 words read as absent while the replies stay intact.

<link rel="stylesheet" href="{{ '/assets/figures/soft-space-a7c999/explorer.css' | relative_url | bust_file_cache }}">
<div id="ss-explorer" data-base="{{ '/assets/figures/soft-space-a7c999/data' | relative_url }}"><p class="ss-pending">Loading explorer…</p></div>
<script src="{{ '/assets/figures/soft-space-a7c999/explorer.js' | relative_url | bust_file_cache }}" defer></script>

## Caveats

- One repeat prompt per model, one prompt set, pushes up to the length of the word.
- The readings in the right-hand column are my interpretation of samples. The counts were fixed by rules written before looking.
- The eigenvectors are computed separately for each model, so "eigenvector 2" in another model is a different vector and may not play the same role.
