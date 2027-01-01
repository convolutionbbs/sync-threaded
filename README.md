# Conversations: a threaded message reader for Synchronet

Reads your BBS's message areas as conversations: every reply sits under the post it answers, across FTN, QWK and local areas.
JavaScript, no build step, runs inside Synchronet for any 80x24 (or larger) ANSI terminal.

![The conversations of a DOVE-Net area, newest first: cyan with something new, blue once read](screenshot.png)

![An open conversation: each reply under the post it answers, with avatars](screenshot-conversation.png)

- **Networks, areas, conversations, posts.** Counts of new posts at every level; the newest activity comes first.
- **Threads from reply links**, and from subjects where a network drops the links.
- **Read marking per post.** Synchronet's own new-message pointer moves up past what was read, so the stock new-message scan stays right.
- **Colours of a post kept:** Ctrl-A, ANSI and pipe codes (`|00`-`|23`), whether or not the BBS expands Renegade codes itself.
- **ANSI art drawn inside the conversation**, in colour, and full-screen through the BBS's own display.
- **Reply and new post** through Synchronet's own `bbs.post_msg()` and the caller's own editor, so network control lines are Synchronet's.
- **Text wrapped to fit.** Lines another editor wrapped too wide become even paragraphs; quotes keep their level, lists and tables stay.
- **Avatars** from Synchronet's own avatar library, beside the first text that leaves room, else below it; top right in the full-screen view.
- **Five colour themes**, saved per caller. F1 shows the keys on every screen.

## Install

Written for and tested on Synchronet 3.21e.

1. Copy `convo.js`, `convo_lib.js`, `convo_ui.js` and `convo_themes.js` to `xtrn/convo/`.
2. Run `jsexec install-xtrn.js ../xtrn/convo`, or add the program by hand in SCFG from the values in `install-xtrn.ini`.
3. Recycle the terminal server.

`convo.js <area code>` opens at that area instead of the list of networks.

To put it on a key of the stock command shell instead, copy `exec/default.js` to `mods/` if it isn't there yet, and add a line to the
`command` list of `main_menu`:

    '/R': { eval: 'bbs.exec("?convo.js", 0, system.exec_dir + "../xtrn/convo/")' },

It works from each caller's next logon. An `ars: '...'` in that line limits who can use it. In an access string, `USER 5` means user 5
and up; one user is `USER = 5`.

## Settings

Optional, in `ctrl/modopts.ini`:

    [threaded-shell]
    max_posts = 5000

`max_posts` is how many of an area's newest posts are loaded; 5000 if it isn't set. Write it without a comma. More posts take longer to open
and more memory for each caller. A change works the next time a caller opens the reader, without a recycle, and updating the program files leaves it alone.

The counts of new posts cover older posts too, so with a low number an area can keep showing new posts the caller can't open there.

## What it writes

- `data/convo/NNNN.json`: posts a caller has read above their new-message pointer. Removed when it is empty.
- The caller's `scan_ptr` and `last_read` for an area, when they leave a conversation.
- `[convolution] theme` in the caller's `data/user/NNNN.ini`.
- Posts, only through `bbs.post_msg()`. It never changes or deletes a stored message.

## Limits

- It loads the newest 5,000 posts of an area, which takes up to about a second. Older posts stay in the message base but are not shown. See `max_posts` under Settings.
- Callers with a screen under 80x24 or without ANSI get Synchronet's own message reader instead.
- No search yet.
- The first screen counts every area, which takes a few seconds on a BBS with hundreds of them.
- A caller on two nodes at once: the read list saved last wins.

## Test

`node reader_test.js` runs the reader under Node with Synchronet stubbed.

## Licence

GPL version 2, as Synchronet itself. See `LICENSE`. By Convolution BBS (convolution.us).
